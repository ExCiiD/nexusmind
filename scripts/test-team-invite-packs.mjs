#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210183000_revoked_invites_cleanup.sql (revoked invitations deleted)
 * and 20261210183100_team_invite_packs.sql (team link generator, ownership hand-over), and of their rollbacks, on a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from the migrations before them. Never connects to
 * production. Covers the abuse cases: non-admin, anon, reused / expired / revoked link, a link bound twice, a pack
 * revoked by someone else, rate limit and quota, hand-over by a non-owner or to a non-member, direct table access.
 *
 * Usage: node scripts/test-team-invite-packs.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M1 = '20261210183000_revoked_invites_cleanup.sql'
const M2 = '20261210183100_team_invite_packs.sql'
const mig1 = forPglite(readFileSync(join(migDir, M1), 'utf-8'))
const mig2 = forPglite(readFileSync(join(migDir, M2), 'utf-8'))
const rb1 = readFileSync(join(repo, 'supabase/rollback/20261210183000_rollback.sql'), 'utf-8')
const rb2 = readFileSync(join(repo, 'supabase/rollback/20261210183100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// pgcrypto's digest, for PGlite (the platform provides the real one).
await db.exec(`create function extensions.digest(t text, a text) returns bytea language sql immutable
  as $f$ select sha256(convert_to(t, 'UTF8')) $f$; grant usage on schema extensions to authenticated, service_role;`)
// Only the migrations before these two, other sessions' work of the same day excluded.
await replay(db, migrationFiles().filter((f) => f < '20261210'))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
const service = (fn) => as(null, fn, 'service_role')
const anon = (fn) => as(null, fn, 'anon')
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
const sha = (t) => createHash('sha256').update(t).digest('hex')

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const ADMIN = id(1), OTHER_ADMIN = id(2), NOBODY = id(3), OUTSIDER = id(4)
const NEW = Array.from({ length: 9 }, (_, i) => id(100 + i))
for (const u of [ADMIN, OTHER_ADMIN, NOBODY, OUTSIDER, ...NEW]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query('insert into public.app_admins (user_id) values ($1), ($2)', [ADMIN, OTHER_ADMIN])

// ════ 1. Revoked invitations ══════════════════════════════════════════════════════════════════════════════════════
section('Revoked invitations: what exists before the migration')
await db.query(`insert into public.access_invites (code, created_by, expires_at, revoked) values
  ('REVOKEDCODE01', $1, now() + interval '1 day', true), ('ACTIVECODE001', $1, now() + interval '1 day', false),
  ('ACTIVECODE002', $1, now() + interval '1 day', false)`, [ADMIN])
const h = (n) => n.repeat(64).slice(0, 64)
await db.query(`insert into public.access_invite_links (token_hash, created_by, expires_at, revoked, used_at) values
  ($2, $1, now() + interval '1 day', true, null), ($3, $1, now() + interval '1 day', true, now()), ($4, $1, now() + interval '1 day', false, null)`,
  [ADMIN, h('a'), h('b'), h('c')])

check('migration 1 applies', (await fails(() => db.exec(mig1))) === null, await fails(() => db.exec(mig1)))
check('migration 1 re-applies', (await fails(() => db.exec(mig1))) === null)
const codes = async () => (await db.query('select code from public.access_invites order by code')).rows.map((r) => r.code)
const links = async () => (await db.query('select token_hash from public.access_invite_links order by token_hash')).rows.map((r) => r.token_hash)
check('revoked code deleted, active ones kept', JSON.stringify(await codes()) === JSON.stringify(['ACTIVECODE001', 'ACTIVECODE002']), await codes())
check('revoked unused link deleted, used one kept', JSON.stringify(await links()) === JSON.stringify([h('b'), h('c')]), await links())

section('Revoking now deletes')
await as(ADMIN, () => db.query(`update public.access_invites set revoked = true where code = 'ACTIVECODE001'`))
check('admin revoking a code (older apps: update) deletes it', !(await codes()).includes('ACTIVECODE001'))
await as(NOBODY, () => db.query(`update public.access_invites set revoked = true where code = 'ACTIVECODE002'`))
check('a non-admin cannot revoke or delete a code', (await codes()).includes('ACTIVECODE002'))
const cId = (await one('select id from public.access_invite_links where token_hash = $1', [h('c')])).id
check('a non-admin cannot revoke a link', (await as(NOBODY, () => one('select public.revoke_access_invite_link($1) as ok', [cId]))).ok === false)
check('revoke_access_invite_link still answers true', (await as(ADMIN, () => one('select public.revoke_access_invite_link($1) as ok', [cId]))).ok === true)
check('… and the link is gone', !(await links()).includes(h('c')))
check('the trigger function is not callable by clients',
  (await one(`select has_function_privilege('authenticated', 'private.delete_revoked_invite()', 'execute') as x`)).x === false)

// ════ 2. Team invite packs ════════════════════════════════════════════════════════════════════════════════════════
section('Migration 2')
check('migration 2 applies', (await fails(() => db.exec(mig2))) === null, await fails(() => db.exec(mig2)))
check('migration 2 re-applies', (await fails(() => db.exec(mig2))) === null, await fails(() => db.exec(mig2)))
const fnCfg = (await db.query(`select p.proname, p.prosecdef, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.proname in ('create_team_invite_pack', 'revoke_team_invite_pack', 'bind_invite_link_user',
  'transfer_group_ownership', 'delete_revoked_invite', 'team_pack_daily_limit')`)).rows
check('every new function pins search_path = ""', fnCfg.length === 6 && fnCfg.every((f) => (f.proconfig ?? []).some((c) => /^search_path=("")?$/.test(c))), fnCfg)
check('… and the RPCs are security definer', fnCfg.filter((f) => f.proname !== 'team_pack_daily_limit').every((f) => f.prosecdef), fnCfg)

section('Who may generate')
check('anon cannot', /permission denied/.test(await fails(() => anon(() => db.query(`select public.create_team_invite_pack('X')`))) ?? ''))
check('a signed-in non-admin cannot', /forbidden/.test(await fails(() => as(NOBODY, () => db.query(`select public.create_team_invite_pack('X')`))) ?? ''))
check('an empty name is refused', /invalid_name/.test(await fails(() => as(ADMIN, () => db.query(`select public.create_team_invite_pack('   ')`))) ?? ''))

section('One action: a group, the generator as owner, 7 single-use links')
// Free the pending-link quota left by section 1.
await db.query('delete from public.access_invite_links')
const pack = (await as(ADMIN, () => one(`select public.create_team_invite_pack('Les Sept', 7) as p`))).p
const tokens = pack.tokens
check('7 tokens returned', Array.isArray(tokens) && tokens.length === 7, pack)
check('tokens are 43-char base64url and distinct', tokens.every((t) => /^[A-Za-z0-9_-]{43}$/.test(t)) && new Set(tokens).size === 7)
const packLinks = (await db.query('select id, token_hash, expires_at from public.access_invite_links where pack_id = $1', [pack.packId])).rows
check('7 links stored, by hash only', packLinks.length === 7 && tokens.every((t) => packLinks.some((l) => l.token_hash === sha(t))))
check('the links expire in 7 days', packLinks.every((l) => Math.abs(new Date(l.expires_at) - Date.now() - 7 * 864e5) < 60_000))
const members = async () => (await db.query('select user_id, role from public.group_members where group_id = $1 order by joined_at, user_id', [pack.groupId])).rows
check('group created, generator owner', JSON.stringify(await members()) === JSON.stringify([{ user_id: ADMIN, role: 'owner' }]), await members())
check('expiry is capped at 14 days', /* p_days 99 */ await (async () => {
  const p = (await as(OTHER_ADMIN, () => one(`select public.create_team_invite_pack('Cap', 99) as p`))).p
  return Math.abs(new Date(p.expiresAt) - Date.now() - 14 * 864e5) < 60_000
})())

section('Direct access is closed')
check('a client cannot read token_hash', /permission denied/.test(await fails(() => as(ADMIN, () => db.query('select token_hash from public.access_invite_links'))) ?? ''))
check('a client cannot insert a pack', /permission denied/.test(await fails(() => as(ADMIN, () => db.query(`insert into public.team_invite_packs (group_id, created_by, expires_at) values ($1, $2, now())`, [pack.groupId, ADMIN]))) ?? ''))
check('a client cannot attach a link to a pack', /permission denied/.test(await fails(() => as(ADMIN, () => db.query(`update public.access_invite_links set pack_id = $1`, [pack.packId]))) ?? ''))
check('another admin does not see my packs', (await as(OTHER_ADMIN, () => db.query('select id from public.team_invite_packs where id = $1', [pack.packId]))).rows.length === 0)
check('the creator sees them', (await as(ADMIN, () => db.query('select id from public.team_invite_packs where id = $1', [pack.packId]))).rows.length === 1)
check('clients cannot claim a link', /permission denied/.test(await fails(() => as(NOBODY, () => db.query('select public.claim_invite_link($1)', [sha(tokens[0])]))) ?? ''))
check('clients cannot bind a link', /permission denied/.test(await fails(() => as(NOBODY, () => db.query('select public.bind_invite_link_user($1, $2)', [packLinks[0].id, NOBODY]))) ?? ''))

section('Sign-ups through the links join the group')
const claim = async (t) => (await service(() => one('select public.claim_invite_link($1) as id', [sha(t)]))).id
const bind = (linkId, u) => service(() => db.query('select public.bind_invite_link_user($1, $2)', [linkId, u]))
check('the site sees the link as valid', (await anon(() => one('select public.invite_link_status($1) as s', [sha(tokens[0])]))).s === 'valid')
const l0 = await claim(tokens[0])
check('first claim wins', !!l0)
check('the same link cannot be claimed twice', (await claim(tokens[0])) == null)
await bind(l0, NEW[0])
check('the new account is in the group as a player', (await members()).some((m) => m.user_id === NEW[0] && m.role === 'player'))
await bind(l0, OUTSIDER)
check('a link binds one account only (no second member through it)', !(await members()).some((m) => m.user_id === OUTSIDER))
check('… and keeps its first account', (await one('select used_by from public.access_invite_links where id = $1', [l0])).used_by === NEW[0])
await bind(l0, null)
check('binding null does nothing', (await one('select used_by from public.access_invite_links where id = $1', [l0])).used_by === NEW[0])

await db.query(`update public.access_invite_links set expires_at = now() - interval '1 minute' where token_hash = $1`, [sha(tokens[1])])
check('an expired link cannot be claimed', (await claim(tokens[1])) == null)
check('… and reads expired', (await anon(() => one('select public.invite_link_status($1) as s', [sha(tokens[1])]))).s === 'expired')

const l2id = packLinks.find((l) => l.token_hash === sha(tokens[2])).id
check('another admin cannot revoke one of my links', (await as(OTHER_ADMIN, () => one('select public.revoke_access_invite_link($1) as ok', [l2id]))).ok === false)
check('I can revoke one link', (await as(ADMIN, () => one('select public.revoke_access_invite_link($1) as ok', [l2id]))).ok === true)
check('a revoked link is deleted and reads invalid', (await anon(() => one('select public.invite_link_status($1) as s', [sha(tokens[2])]))).s === 'invalid')
check('… and cannot be claimed', (await claim(tokens[2])) == null)

section('The site: anon learns one boolean only (IP1)')
const isTeam = async (h) => (await anon(() => db.query('select public.invite_link_is_team($1) as t', [h]))).rows
const valid = await isTeam(sha(tokens[3]))
check('a usable team link: true, one boolean column, nothing else', valid.length === 1 && Object.keys(valid[0]).length === 1 && valid[0].t === true, valid)
const plain = await as(ADMIN, () => one('select public.create_access_invite_link(null, 1) as t'))
check('a plain account link: false', (await isTeam(sha(plain.t)))[0].t === false)
check('a used team link: false', (await isTeam(sha(tokens[0])))[0].t === false)
check('an expired team link: false', (await isTeam(sha(tokens[1])))[0].t === false)
check('a revoked team link: false', (await isTeam(sha(tokens[2])))[0].t === false)
check('an unknown hash: false', (await isTeam('f'.repeat(64)))[0].t === false)
check('a malformed value: false', (await isTeam('not-a-hash'))[0].t === false && (await isTeam(null))[0].t === false)
check('anon cannot read the links or packs directly', /permission denied/.test(await fails(() => anon(() => db.query('select pack_id from public.access_invite_links'))) ?? '')
  && /permission denied/.test(await fails(() => anon(() => db.query('select group_id from public.team_invite_packs'))) ?? ''))
// Free the quota for the next sections.
await db.query('delete from public.access_invite_links where token_hash = $1', [sha(plain.t)])

for (let i = 3; i < 7; i++) await bind(await claim(tokens[i]), NEW[i])
check('6 people in the group (owner + 5 joined)', (await members()).length === 6, await members())
check('another admin cannot revoke my pack', (await as(OTHER_ADMIN, () => one('select public.revoke_team_invite_pack($1) as n', [pack.packId]))).n === 0)
check('a non-admin cannot revoke it', (await as(NOBODY, () => one('select public.revoke_team_invite_pack($1) as n', [pack.packId]))).n === 0)
check('revoking the pack counts only unused links (the expired one)', (await as(ADMIN, () => one('select public.revoke_team_invite_pack($1) as n', [pack.packId]))).n === 1)
check('those who joined stay', (await members()).length === 6)

section('A full pack: 8 people')
const full = (await as(ADMIN, () => one(`select public.create_team_invite_pack('Huit', 7) as p`))).p
for (let i = 0; i < 7; i++) await bind(await claim(full.tokens[i]), NEW[i])
const fullMembers = (await db.query('select role from public.group_members where group_id = $1', [full.groupId])).rows
check('8 members: 1 owner + 7 players', fullMembers.length === 8 && fullMembers.filter((m) => m.role === 'owner').length === 1, fullMembers)

section('Rate limit and quota')
check('the pending-link quota stops a pack that would pass 20', await (async () => {
  await db.query(`insert into public.access_invite_links (token_hash, created_by, expires_at)
    select md5(g::text) || md5((g + 1000)::text), $1, now() + interval '1 day' from generate_series(1, 14) g`, [ADMIN])
  return /quota/.test(await fails(() => as(ADMIN, () => db.query(`select public.create_team_invite_pack('Q')`))) ?? '')
})())
await db.query(`delete from public.access_invite_links where pack_id is null and created_by = $1`, [ADMIN])
check('a 3rd pack in 24 h is allowed', (await fails(() => as(ADMIN, () => db.query(`select public.create_team_invite_pack('Trois')`)))) === null)
check('a 4th pack in 24 h is refused', /rate_limited/.test(await fails(() => as(ADMIN, () => db.query(`select public.create_team_invite_pack('Quatre')`))) ?? ''))

section('IP1: the players are told the creator keeps staff access')
const packGroups = (u) => as(u, async () => (await db.query('select group_id, group_name, creator_id, creator_role from public.my_team_pack_groups()')).rows)
const seen = await packGroups(NEW[0])
check('a player of the pack group sees it, with the creator and role', seen.some((r) => r.group_id === full.groupId && r.creator_id === ADMIN && r.creator_role === 'owner'), seen)
check('the creator does not see his own packs there', (await packGroups(ADMIN)).length === 0)
check('an outsider sees nothing', (await packGroups(OUTSIDER)).length === 0)
check('anon cannot call it', /permission denied/.test(await fails(() => anon(() => db.query('select * from public.my_team_pack_groups()'))) ?? ''))
check('it pins search_path', ((await one("select proconfig from pg_proc where proname = 'my_team_pack_groups'")).proconfig ?? []).some((c) => /^search_path=/.test(c)))

// ════ 3. Ownership hand-over ══════════════════════════════════════════════════════════════════════════════════════
section('Ownership hand-over')
const G = full.groupId
const roleOf = async (u) => (await one('select role, also_plays from public.group_members where group_id = $1 and user_id = $2', [G, u]))
const tr = (by, to, mine = 'analyst') => as(by, () => db.query('select public.transfer_group_ownership($1, $2, $3)', [G, to, mine]))
check('a player cannot hand ownership over', /FORBIDDEN/.test(await fails(() => tr(NEW[0], NEW[1])) ?? ''))
check('an outsider cannot', /FORBIDDEN/.test(await fails(() => tr(OUTSIDER, OUTSIDER)) ?? ''))
check('not to a non-member', /NOT_FOUND/.test(await fails(() => tr(ADMIN, OUTSIDER)) ?? ''))
check('not to oneself', /INVALID_TARGET/.test(await fails(() => tr(ADMIN, ADMIN)) ?? ''))
check('not keeping owner (one owner per group)', /INVALID_ROLE/.test(await fails(() => tr(ADMIN, NEW[0], 'owner')) ?? ''))
check('not with no role', /INVALID_ROLE/.test(await fails(() => tr(ADMIN, NEW[0], null)) ?? ''))
check('anon cannot call it', /permission denied/.test(await fails(() => anon(() => db.query('select public.transfer_group_ownership($1, $2)', [G, NEW[0]]))) ?? ''))
const t1 = await fails(() => as(ADMIN, () => db.query('select public.transfer_group_ownership($1, $2)', [G, NEW[0]])))
check('owner → member (default): the member is owner, I am analyst', t1 === null && (await roleOf(NEW[0])).role === 'owner' && (await roleOf(ADMIN)).role === 'analyst', [t1, await roleOf(NEW[0]), await roleOf(ADMIN)])
check('still one owner', Number((await one("select count(*) as n from public.group_members where group_id = $1 and role = 'owner'", [G])).n) === 1)
check('a player made owner keeps playing', (await roleOf(NEW[0])).also_plays === true)
check('created_by moves to the new owner', (await one('select created_by from public.groups where id = $1', [G])).created_by === NEW[0])
check('the former owner keeps reading as staff', (await one('select private.is_group_staff($1, $2) as s', [G, ADMIN])).s === true)
check('the former owner can no longer hand over', /FORBIDDEN/.test(await fails(() => tr(ADMIN, NEW[3])) ?? ''))
check('the new owner manages the group (set_member_role)', (await fails(() => as(NEW[0], () => db.query("select public.set_member_role($1, $2, 'coach')", [G, NEW[1]])))) === null)
check('the new owner can hand it back, as coach', (await fails(() => tr(NEW[0], ADMIN, 'coach'))) === null
  && (await roleOf(ADMIN)).role === 'owner' && (await roleOf(NEW[0])).role === 'coach')

section('Hand-over: Cyber review follow-ups (IP2, abuse cases)')
const notifs = async (u) => (await db.query(`select data from public.notifications where user_id = $1 and type = 'group_ownership_received' order by created_at`, [u])).rows
check('IP2: the new owner was notified each time', (await notifs(NEW[0])).length === 1 && (await notifs(ADMIN)).length === 1, [await notifs(NEW[0]), await notifs(ADMIN)])
check('… with the group and who handed it over', (await notifs(NEW[0]))[0]?.data?.groupName === 'Huit' && (await notifs(NEW[0]))[0]?.data?.groupId === G)
// A member who already owns 10 groups cannot be made owner of an 11th.
for (let i = 0; i < 10; i++) {
  const g = (await one(`insert into public.groups (name, kind, created_by) values ($1, 'team', $2) returning id`, [`Full ${i}`, NEW[5]])).id
  await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner')`, [g, NEW[5]])
}
check('not to a member who already owns 10 groups', /too many groups/.test(await fails(() => tr(ADMIN, NEW[5])) ?? ''))
check('… and nothing changed', (await roleOf(ADMIN)).role === 'owner' && (await roleOf(NEW[5])).role !== 'owner')

check('owner → member again, I become analyst', (await fails(() => tr(ADMIN, NEW[4]))) === null && (await roleOf(NEW[4])).role === 'owner')
check('the former owner cannot change a role', /FORBIDDEN/.test(await fails(() => as(ADMIN, () => db.query(`select public.set_member_role($1, $2, 'coach')`, [G, NEW[1]]))) ?? ''))
check('… nor staff roles', /FORBIDDEN/.test(await fails(() => as(ADMIN, () => db.query(`select public.set_member_staff_roles($1, $2, array['coach'])`, [G, NEW[1]]))) ?? ''))
await as(ADMIN, () => db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, NEW[1]]))
check('… nor remove a member', !!(await roleOf(NEW[1])))
check('… nor hand the group over', /FORBIDDEN/.test(await fails(() => tr(ADMIN, NEW[1])) ?? ''))
await as(NEW[4], () => db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, ADMIN]))
check('the new owner removes the former owner (remove_member)', !(await roleOf(ADMIN)))
check('once the creator is gone, the players are no longer told', !(await packGroups(NEW[1])).some((r) => r.group_id === G))
check('the former owner no longer reads as staff', (await one('select private.is_group_staff($1, $2) as s', [G, ADMIN])).s === false)
check('IP1 ready: « none » = the former owner leaves the group', (await fails(() => tr(NEW[4], NEW[3], 'none'))) === null
  && !(await roleOf(NEW[4])) && (await roleOf(NEW[3])).role === 'owner'
  && Number((await one(`select count(*) as n from public.group_members where group_id = $1 and role = 'owner'`, [G])).n) === 1)
check('nit: the daily limit is not callable by clients',
  (await one(`select has_function_privilege('authenticated', 'private.team_pack_daily_limit()', 'execute') as x`)).x === false)

section('A pack whose group is deleted')
const gone = (await as(OTHER_ADMIN, () => one(`select public.create_team_invite_pack('Disparue') as p`))).p
const claimedBefore = await claim(gone.tokens[0])
await db.query('delete from public.groups where id = $1', [gone.groupId])
check('the pack and its links are gone with the group', Number((await one('select count(*) as n from public.access_invite_links where pack_id = $1', [gone.packId])).n) === 0
  && Number((await one('select count(*) as n from public.team_invite_packs where id = $1', [gone.packId])).n) === 0)
check('binding a link claimed before the deletion: no error, no membership', (await fails(() => bind(claimedBefore, OUTSIDER))) === null
  && Number((await one('select count(*) as n from public.group_members where user_id = $1', [OUTSIDER])).n) === 0)
check('its other links cannot be claimed', (await claim(gone.tokens[1])) == null)
check('… and read invalid', (await anon(() => one('select public.invite_link_status($1) as s', [sha(gone.tokens[1])]))).s === 'invalid')

// ════ 4. Rollbacks ═══════════════════════════════════════════════════════════════════════════════════════════════
section('Rollbacks')
const pendingPackLinks = Number((await one('select count(*) as n from public.access_invite_links where pack_id is not null and used_at is null')).n)
check('rollback 2 applies', (await fails(() => db.exec(rb2))) === null, await fails(() => db.exec(rb2)))
check('rollback 2 re-applies', (await fails(() => db.exec(rb2))) === null)
check('… unused pack links were revoked (and deleted) first', pendingPackLinks > 0
  && Number((await one(`select count(*) as n from public.access_invite_links where used_at is null and created_by = $1`, [ADMIN])).n) === 0)
check('… pack objects are gone', (await one(`select to_regclass('public.team_invite_packs') as t, to_regprocedure('public.transfer_group_ownership(uuid,uuid,text)') as f`)).t === null)
check('… groups and members stay', (await db.query('select 1 from public.group_members where group_id = $1', [G])).rows.length >= 6)
check('… the notification type left the constraint', !(await one("select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'notifications_type_check'")).d.includes('group_ownership_received'))
check('rollback 1 applies', (await fails(() => db.exec(rb1))) === null, await fails(() => db.exec(rb1)))
check('rollback 1 re-applies', (await fails(() => db.exec(rb1))) === null)
await db.query(`insert into public.access_invites (code, created_by, expires_at) values ('BACKAGAIN0001', $1, now() + interval '1 day')`, [ADMIN])
await as(ADMIN, () => db.query(`update public.access_invites set revoked = true where code = 'BACKAGAIN0001'`))
check('after rollback, revoking marks again', (await codes()).includes('BACKAGAIN0001'))
check('both migrations apply again after the rollbacks', (await fails(async () => { await db.exec(mig1); await db.exec(mig2) })) === null)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
