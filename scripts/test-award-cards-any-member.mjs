#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261205210000_award_cards_any_member.sql (group_members.card_look,
 * private.can_write_award_card(name, p_own), the three award-cards policies) and its rollback, on a throw-away Postgres
 * (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-award-cards-any-member.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261205210000_award_cards_any_member.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261205210000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
await db.exec('grant select, insert, update, delete on storage.objects to authenticated')

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
// A failed multi-statement exec can leave PGlite's implicit transaction open and aborted: close it, or every later
// statement fails with « current transaction is aborted ».
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), WINNER = u(2), MATE = u(3), OUTSIDER = u(4), OWNER2 = u(5)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
const PA = 'A'.repeat(30), PB = 'B'.repeat(30), PX = 'X'.repeat(30), PL = 'L'.repeat(30)
for (const id of [OWNER, WINNER, MATE, OUTSIDER, OWNER2]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'player', 'Winner'), ($1, $4, 'player', 'Mate'),
  ($5, $6, 'owner', 'Owner2'), ($5, $7, 'player', 'Out'), ($5, $3, 'player', 'Winner')`, [G, OWNER, WINNER, MATE, G2, OWNER2, OUTSIDER])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2", [PA, WINNER])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2", [PB, MATE])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2", [PX, OUTSIDER])
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status)
  values ($1, 'Linked', 'EUW', 'EUW1', $2, 'verified')`, [WINNER, PL])

const wk = async (days) => (await one(`select to_char(date_trunc('week', (now() at time zone 'Europe/Paris'))::date - $1::int, 'YYYY-MM-DD') as w`, [days])).w
const week = await wk(7), oldWeek = await wk(49), otherWeek = await wk(14)
const award = (w, kind, p) => db.query(`insert into public.group_weekly_awards (group_id, week_key, kind, winner_puuid, roster_puuids, rule_version)
  values ($1, $2::date, $3, $4, array[$4], 1)`, [G, w, kind, p])
await award(week, 'mvp', PA)
await award(week, 'grinder', PL)
await award(week, 'addicted', PX) // the outsider's puuid won in G, but they are not a member of G
await award(oldWeek, 'mvp', PA)
await award(otherWeek, 'mvp', PB) // MATE won another week, not this one

const path = (p, w = week, g = G) => `${g}/${w}/${p}.png`
const can = (user, name, own) => as(user, async () => (await one('select private.can_write_award_card($1, $2) as ok', [name, own])).ok)
const create = (user, name) => fails(() => as(user, () => db.query(`insert into storage.objects (bucket_id, name, owner) values ('award-cards', $1, $2)`, [name, user])))
const sees = async (user, name) => (await as(user, () => db.query(`select 1 from storage.objects where bucket_id = 'award-cards' and name = $1`, [name]))).rows.length === 1
const replace = async (user, name) => (await as(user, () => db.query(`update storage.objects set metadata = jsonb_build_object('by', $2::text) where bucket_id = 'award-cards' and name = $1 returning 1`, [name, user]))).rows.length
const clear = () => db.exec(`delete from storage.objects where bucket_id = 'award-cards'`)

// ── 1. Applies after all the others, twice ──────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
const fns = (await db.query(`select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'can_write_award_card'`)).rows.map((r) => r.f)
check('only the two-argument function is left', JSON.stringify(fns) === JSON.stringify(['private.can_write_award_card(text,boolean)']), JSON.stringify(fns))
const pols = (await db.query(`select policyname, cmd from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'award cards:%' order by cmd`)).rows
check('three award-cards policies (insert, select, update)', JSON.stringify(pols.map((p) => p.cmd)) === JSON.stringify(['INSERT', 'SELECT', 'UPDATE']), JSON.stringify(pols))

// ── 2. card_look ────────────────────────────────────────────────────────────────────────────────────────────────────
section('card_look')
const setLook = (user, target, look) => as(user, async () => (await db.query(
  'update public.group_members set card_look = $3::jsonb where group_id = $1 and user_id = $2 returning 1', [G, target, look])).rows.length)
const lookOf = async (user) => (await one('select card_look from public.group_members where group_id = $1 and user_id = $2', [G, user])).card_look
const small = JSON.stringify({ background: 'nuages', trim: 'celtique', tint: '#ff0000', blur: 4, light: 0.5, frame: 'mvp' })
check('an object under 1 KB is accepted', (await fails(() => setLook(MATE, MATE, small))) === null && (await lookOf(MATE))?.trim === 'celtique')
// Sized as Postgres prints the jsonb (`{"k": "…"}`, 9 bytes around the value), which is what the check measures.
const sized = (n) => JSON.stringify({ k: 'x'.repeat(n - 9) })
const sizeOf = async (s) => (await one('select octet_length($1::jsonb::text)::int as n', [s])).n
check('the sizing helper measures what the check measures', (await sizeOf(sized(1024))) === 1024, String(await sizeOf(sized(1024))))
check('an object of exactly 1024 bytes passes, 1025 is refused',
  (await fails(() => setLook(MATE, MATE, sized(1024)))) === null && (await fails(() => setLook(MATE, MATE, sized(1025)))) !== null)
check('an object over 1 KB is refused', (await fails(() => setLook(MATE, MATE, JSON.stringify({ k: 'x'.repeat(2000) })))) !== null)
check('an array is refused', (await fails(() => setLook(MATE, MATE, '[1,2]'))) !== null)
check('a string is refused', (await fails(() => setLook(MATE, MATE, '"nuages"'))) !== null)
check('a number is refused', (await fails(() => setLook(MATE, MATE, '3'))) !== null)
check('null is accepted (no look)', (await fails(() => setLook(MATE, MATE, null))) === null)
await setLook(WINNER, WINNER, small)
check('a member cannot write another member\'s card_look', (await setLook(MATE, WINNER, JSON.stringify({ trim: 'hack' }))) === 0 && (await lookOf(WINNER))?.trim === 'celtique')
check('the owner cannot write another member\'s card_look either', (await fails(() => setLook(OWNER, WINNER, JSON.stringify({ trim: 'hack' })))) === null && (await lookOf(WINNER))?.trim === 'celtique')
check('a non-member cannot write it', (await setLook(OUTSIDER, WINNER, JSON.stringify({ trim: 'hack' }))) === 0)
check('the grant does not open other columns (role)', (await fails(() => as(MATE, () => db.query(`update public.group_members set role = 'owner' where group_id = $1 and user_id = $2`, [G, MATE])))) !== null)
check('a member of the group reads a teammate\'s card_look', (await as(MATE, () => one('select card_look from public.group_members where group_id = $1 and user_id = $2', [G, WINNER])))?.card_look?.trim === 'celtique')
check('policy members_update_self_profile still in place', (await one(`select count(*)::int as n from pg_policies where tablename = 'group_members' and policyname = 'members_update_self_profile'`)).n === 1)

// ── 3. The award cards ──────────────────────────────────────────────────────────────────────────────────────────────
section('can_write_award_card(name, p_own)')
check('teammate, winner\'s path, p_own false: true', (await can(MATE, path(PA), false)) === true)
check('teammate, winner\'s path, p_own true: false', (await can(MATE, path(PA), true)) === false)
check('winner, own path, p_own true: true', (await can(WINNER, path(PA), true)) === true)
check('winner, linked-account path, p_own true: true', (await can(WINNER, path(PL), true)) === true)
check('default p_own is true (one argument = the old winner-only rule)', (await as(MATE, async () => (await one('select private.can_write_award_card($1) as ok', [path(PA)])).ok)) === false)

section('storage: a teammate creates the winner\'s card')
check('teammate creates the winner\'s card', (await create(MATE, path(PA))) === null)
check('teammate reads it', await sees(MATE, path(PA)))
check('the winner reads it', await sees(WINNER, path(PA)))
check('the owner (member) reads it', await sees(OWNER, path(PA)))
check('teammate cannot replace it', (await replace(MATE, path(PA))) === 0)
check('owner (not the winner) cannot replace it', (await replace(OWNER, path(PA))) === 0)
check('the winner replaces it', (await replace(WINNER, path(PA))) === 1)
check('a non-member does not read it', !(await sees(OUTSIDER, path(PA))))
check('a non-member cannot replace it', (await replace(OUTSIDER, path(PA))) === 0)
await clear()

section('storage: the winner\'s own card')
check('winner creates own card', (await create(WINNER, path(PA))) === null)
check('winner reads own card', await sees(WINNER, path(PA)))
check('winner replaces own card', (await replace(WINNER, path(PA))) === 1)
check('winner creates the card of their linked account', (await create(WINNER, path(PL))) === null)
check('a teammate can create the card of another winner of the week (PL)', (await can(MATE, path(PL), false)) === true)
await clear()

section('refused in every case')
const refused = async (label, user, name) => {
  const f = await can(user, name, false), t = await can(user, name, true), c = await create(user, name)
  check(`${label}: refused (p_own false, p_own true, insert)`, f === false && t === false && c !== null, JSON.stringify({ f, t, insert: c }))
}
await refused('non-member, their own puuid that won in G', OUTSIDER, path(PX))
await refused('non-member, a winner\'s puuid', OUTSIDER, path(PA))
await refused('member of another group only (G2 owner)', OWNER2, path(PA))
await refused('puuid that did not win this week (won another week)', MATE, path(PB))
await refused('puuid that did not win this week, winner asks', WINNER, path(PB))
await refused('unknown puuid', MATE, path('Z'.repeat(30)))
await refused('winner, week older than 6 weeks', WINNER, path(PA, oldWeek))
await refused('teammate, week older than 6 weeks', MATE, path(PA, oldWeek))
await refused('winner, the group of another of their memberships (G2)', WINNER, path(PA, week, G2))
const bad = {
  'leading /': `/${path(PA)}`,
  'trailing /': `${path(PA)}/`,
  'double /': `${G}//${week}/${PA}.png`,
  'extra folder': `${G}/${week}/x/${PA}.png`,
  'uppercase uuid': `${G.toUpperCase()}/${week}/${PA}.png`,
  'uuid without dashes': `${G.replaceAll('-', '')}/${week}/${PA}.png`,
  'braced uuid': `{${G}}/${week}/${PA}.png`,
  'date YYYYMMDD': `${G}/${week.replaceAll('-', '')}/${PA}.png`,
  'date DD-MM-YYYY': `${G}/${week.split('-').reverse().join('-')}/${PA}.png`,
  'date with time': `${G}/${week}T00:00/${PA}.png`,
  '.jpg': `${G}/${week}/${PA}.jpg`,
  '.PNG': `${G}/${week}/${PA}.PNG`,
  '.png.png': `${G}/${week}/${PA}.png.png`,
  'no extension': `${G}/${week}/${PA}`,
}
for (const [label, name] of Object.entries(bad)) {
  await refused(`non-canonical path (${label}), teammate`, MATE, name)
  check(`non-canonical path (${label}), winner p_own true: refused`, (await can(WINNER, name, true)) === false)
}
check('anon cannot call the function', (await fails(() => asAnon(() => db.query('select private.can_write_award_card($1, false)', [path(PA)])))) !== null)
check('signed-out authenticated (no sub): false', (await as('', async () => (await one('select private.can_write_award_card($1, false) as ok', [path(PA)])).ok)) === false)

// ── 4. Rollback, then the migration again ───────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback passes', err === null, err)
if (err === null) {
  check('after rollback: card_look is gone', (await one(`select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'group_members' and column_name = 'card_look'`)).n === 0)
  check('after rollback: a teammate can no longer create the winner\'s card', (await create(MATE, path(PA))) !== null)
  check('after rollback: the winner still creates own card', (await create(WINNER, path(PA))) === null)
  check('after rollback: a teammate does not read it', !(await sees(MATE, path(PA))))
  await clear()
  err = await fails(() => db.exec(rollback))
  check('rollback re-runs', err === null, err)
}
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)
check('after re-apply: a teammate creates the winner\'s card again', (await create(MATE, path(PA))) === null)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
