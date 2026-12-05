#!/usr/bin/env node
/**
 * End-to-end check of three migrations of 05/12/2026, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt
 * from every migration of supabase/migrations. Never connects to production.
 *   20261205150000_award_cards.sql          bucket award-cards, private.can_write_award_card (Cyber AC1)
 *   20261205170000_task_requests.sql        tasks.kind/payload/opened_at/discord_reminded_at, tasks_guard_marks (TR1, TR3),
 *                                           mark_task_opened, request_review, game_vod_links, close_pov_requests
 *   20261205190000_objective_rules_v7.sql   private.max_objective_rules_version() = 7
 * and their rollbacks (supabase/rollback/).
 *
 * Usage: node scripts/test-task-requests-award-cards.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M1 = '20261205150000_award_cards.sql'
const M2 = '20261205170000_task_requests.sql'
const M3 = '20261205190000_objective_rules_v7.sql'
const sqlOf = (f) => forPglite(readFileSync(join(migDir, f), 'utf-8'))
const rollbackOf = (f) => readFileSync(join(repo, 'supabase/rollback', `${f.slice(0, 14)}_rollback.sql`), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// 20261205210000_award_cards_any_member.sql replaces can_write_award_card(text) by (text, boolean) and changes who may
// create and read a card: it has its own test (scripts/test-award-cards-any-member.mjs). This one checks the three
// migrations of 05/12 as they were applied in production, so it stops before it.
const M4 = '20261205210000_award_cards_any_member.sql'
const later = migrationFiles().filter((f) => f > M3 && f < M4)
await replay(db, migrationFiles().filter((f) => f < M1))
// What the platform grants on storage.objects in production (the Storage API runs as authenticated).
await db.exec('grant select, insert, update, delete on storage.objects to authenticated')

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
async function apply(file) { return fails(() => db.exec(sqlOf(file))) }

// ── Seed (before the migrations: TR1 needs a task that already exists) ──────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), PLAYER = u(3), PLAYER2 = u(4), OUTSIDER = u(5), OWNER2 = u(6), PLAYER3 = u(7), MANAGER = u(8)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '10000000-0000-0000-0000-000000000002'
const puuid = (c) => c.repeat(30)
const PA = puuid('A'), PB = puuid('B'), PX = puuid('X'), PL = puuid('L'), PC = puuid('C')

for (const id of [OWNER, COACH, PLAYER, PLAYER2, OUTSIDER, OWNER2, PLAYER3, MANAGER]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'coach', 'Coach'), ($1, $4, 'player', 'Player'), ($1, $5, 'player', 'Player2'),
  ($1, $9, 'manager', 'Manager'),
  ($6, $7, 'owner', 'Owner2'), ($6, $8, 'player', 'Player3'), ($6, $5, 'player', 'Player2')`,
[G, OWNER, COACH, PLAYER, PLAYER2, G2, OWNER2, PLAYER3, MANAGER])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'Out')`, [G2, OUTSIDER])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3", [PA, PLAYER, G])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3", [PB, PLAYER2, G])
await db.query("update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2", [PX, OUTSIDER])
await db.query("update public.group_members set puuid = $1, puuid_status = 'not_found' where user_id = $2", [PC, COACH])
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status)
  values ($1, 'Linked', 'EUW', 'EUW1', $2, 'verified')`, [PLAYER, PL])

const oldTask = (await one(`insert into public.tasks (group_id, title, assignee_id, created_by) values ($1, 'old task', $2, $3) returning id`, [G, PLAYER, COACH])).id

const ev = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
  values ($1, 'scrim', 'vs Aegis', now() - interval '1 day', now() - interval '1 day' + interval '2 hours', $2) returning id`, [G, OWNER])).id
const session = (await one('select id from public.team_sessions where calendar_event_id = $1', [ev]))?.id
  ?? (await one('insert into public.team_sessions (group_id, calendar_event_id) values ($1, $2) returning id', [G, ev])).id
const game = (await one(`insert into public.team_session_games (session_id, match_id, reported_by) values ($1, 'EUW1_1', $2) returning id`, [session, COACH])).id
const summary = (v) => JSON.stringify({ players: { positions: 'timeline', objectiveRules: { v } } })
const writeSummary = (v) => as(COACH, async () => (await one('select public.set_team_game_timeline_summary($1, $2::jsonb, true) as ok', [game, summary(v)])).ok)

// ── 1. Migrations apply, after the previous ones, twice ─────────────────────────────────────────────────────────────
section('Migrations')
check(`${M1} applies`, (await apply(M1)) === null, await apply(M1))
check(`${M1} re-runs`, (await apply(M1)) === null)
const e2 = await apply(M2)
check(`${M2} applies`, e2 === null, e2)
check(`${M2} re-runs`, (await apply(M2)) === null, await apply(M2))

section('set_team_game_timeline_summary before migration 3')
check('v6 accepted before migration 3', (await writeSummary(6)) === true)
check('v7 refused before migration 3', (await writeSummary(7)) === false)
const e3 = await apply(M3)
check(`${M3} applies`, e3 === null, e3)
check(`${M3} re-runs`, (await apply(M3)) === null)
const eLater = await fails(() => replay(db, later))
check(`later migrations (${later.length}) still apply`, eLater === null, eLater)
check('v7 accepted after migration 3', (await writeSummary(7)) === true)
check('v6 still accepted after migration 3', (await writeSummary(6)) === true)
check('v8 refused after migration 3', (await writeSummary(8)) === false)

// ── 2. Award cards ──────────────────────────────────────────────────────────────────────────────────────────────────
section('can_write_award_card')
const week = (await one(`select to_char(date_trunc('week', (now() at time zone 'Europe/Paris'))::date - 7, 'YYYY-MM-DD') as w`)).w
const oldWeek = (await one(`select to_char(date_trunc('week', (now() at time zone 'Europe/Paris'))::date - 49, 'YYYY-MM-DD') as w`)).w
const award = (w, kind, p) => db.query(`insert into public.group_weekly_awards (group_id, week_key, kind, winner_puuid, roster_puuids, rule_version)
  values ($1, $2::date, $3, $4, array[$4], 1)`, [G, w, kind, p])
await award(week, 'mvp', PA)
await award(week, 'grinder', PL)
await award(week, 'addicted', PX) // the outsider's puuid wins in G (they are not a member of G)
await award(oldWeek, 'mvp', PA)
const can = (user, name) => as(user, async () => (await one('select private.can_write_award_card($1) as ok', [name])).ok)
const upload = (user, name) => as(user, () => db.query(`insert into storage.objects (bucket_id, name, owner) values ('award-cards', $1, $2)`, [name, user]))

check('bucket award-cards is private, PNG, 2 MB', JSON.stringify(await one(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'award-cards'`))
  === JSON.stringify({ public: false, file_size_limit: 2097152, allowed_mime_types: ['image/png'] }), JSON.stringify(await one(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'award-cards'`)))
check('winner, own puuid: accepted', (await can(PLAYER, `${G}/${week}/${PA}.png`)) === true)
check('winner, linked account puuid: accepted', (await can(PLAYER, `${G}/${week}/${PL}.png`)) === true)
check('winner can upload through the storage policy', (await fails(() => upload(PLAYER, `${G}/${week}/${PA}.png`))) === null)
check('winner can read their card back (upsert)', (await as(PLAYER, () => db.query(`select 1 from storage.objects where bucket_id = 'award-cards'`))).rows.length === 1)
check('another member cannot read it', (await as(PLAYER2, () => db.query(`select 1 from storage.objects where bucket_id = 'award-cards'`))).rows.length === 0)
check('another puuid (a teammate claims the winner\'s card): refused', (await can(PLAYER2, `${G}/${week}/${PA}.png`)) === false)
check('another puuid: upload refused by the policy', (await fails(() => upload(PLAYER2, `${G}/${week}/${PA}.png`))) !== null)
check('non-member (their puuid won in G): refused', (await can(OUTSIDER, `${G}/${week}/${PX}.png`)) === false)
check('non-winner (verified member, no award): refused', (await can(PLAYER2, `${G}/${week}/${PB}.png`)) === false)
check('unverified puuid: refused', (await can(COACH, `${G}/${week}/${PC}.png`)) === false)
check('week older than 6 weeks: refused', (await can(PLAYER, `${G}/${oldWeek}/${PA}.png`)) === false)
check('week with no award (winner elsewhere): refused', (await can(PLAYER, `${G}/${(await one(`select to_char($1::date - 14, 'YYYY-MM-DD') as w`, [week])).w}/${PA}.png`)) === false)
const bad = {
  'leading /': `/${G}/${week}/${PA}.png`,
  'trailing /': `${G}/${week}/${PA}.png/`,
  'double /': `${G}//${week}/${PA}.png`,
  'extra folder': `${G}/${week}/x/${PA}.png`,
  'uppercase uuid': `${G.toUpperCase()}/${week}/${PA}.png`,
  'uuid without dashes': `${G.replaceAll('-', '')}/${week}/${PA}.png`,
  'braced uuid': `{${G}}/${week}/${PA}.png`,
  'date YYYYMMDD': `${G}/${week.replaceAll('-', '')}/${PA}.png`,
  'date DD-MM-YYYY': `${G}/${week.split('-').reverse().join('-')}/${PA}.png`,
  'date with time': `${G}/${week}T00:00/${PA}.png`,
  '.jpg extension': `${G}/${week}/${PA}.jpg`,
  '.PNG extension': `${G}/${week}/${PA}.PNG`,
  '.png.png': `${G}/${week}/${PA}.png.png`,
  'no extension': `${G}/${week}/${PA}`,
}
for (const [label, name] of Object.entries(bad)) check(`non-canonical path (${label}): refused`, (await can(PLAYER, name)) === false, name)
check('anon cannot call it', (await fails(async () => {
  await db.exec('set role anon'); try { await db.query('select private.can_write_award_card($1)', [`${G}/${week}/${PA}.png`]) } finally { await db.exec('reset role') }
})) !== null)

// ── 3. tasks guard ──────────────────────────────────────────────────────────────────────────────────────────────────
section('tasks: guard (TR1, TR3)')
check('TR1: a task that existed before counts as reminded', (await one('select discord_reminded_at is not null as r from public.tasks where id = $1', [oldTask])).r === true)
check('TR1: the default is dropped', (await one(`select column_default from information_schema.columns where table_schema = 'public' and table_name = 'tasks' and column_name = 'discord_reminded_at'`)).column_default === null)
const t1 = (await as(COACH, () => one(`insert into public.tasks (group_id, title, assignee_id, created_by, opened_at, discord_reminded_at)
  values ($1, 'new', $2, $3, now(), now()) returning id, created_by, opened_at, discord_reminded_at`, [G, PLAYER, PLAYER])))
check('insert: created_by forced to the caller', t1.created_by === COACH)
check('insert: opened_at and discord_reminded_at forced to null', t1.opened_at === null && t1.discord_reminded_at === null)
check('insert of a review_request by a client: refused', (await fails(() => as(COACH, () => db.query(`insert into public.tasks (group_id, title, assignee_id, kind, payload)
  values ($1, 'fake', $2, 'review_request', '{"matchId":"EUW1_5"}')`, [G, COACH])))) !== null)
const pov = (await as(COACH, () => one(`insert into public.tasks (group_id, title, assignee_id, kind, payload)
  values ($1, 'POV', $2, 'pov_request', '{"matchId":"EUW1_7000000123"}') returning id, kind`, [G, PLAYER])))
check('insert of a pov_request by the staff: accepted', pov?.kind === 'pov_request')
check('player cannot insert a task', (await fails(() => as(PLAYER, () => db.query(`insert into public.tasks (group_id, title, assignee_id) values ($1, 'x', $2)`, [G, PLAYER])))) !== null)
const read = (id) => one('select created_by, kind, payload, opened_at, discord_reminded_at, status from public.tasks where id = $1', [id])
await as(PLAYER, () => db.query(`update public.tasks set opened_at = now(), discord_reminded_at = now() where id = $1`, [t1.id]))
let r = await read(t1.id)
check('assignee cannot write opened_at / discord_reminded_at', r.opened_at === null && r.discord_reminded_at === null)
await as(COACH, () => db.query(`update public.tasks set opened_at = now(), discord_reminded_at = now() where id = $1`, [t1.id]))
r = await read(t1.id)
check('staff cannot write opened_at / discord_reminded_at', r.opened_at === null && r.discord_reminded_at === null)
await as(COACH, () => db.query(`update public.tasks set created_by = $2, kind = 'review_request', payload = '{"x":1}' where id = $1`, [pov.id, PLAYER]))
r = await read(pov.id)
check('staff cannot change created_by, kind or payload', r.created_by === COACH && r.kind === 'pov_request' && r.payload?.matchId === 'EUW1_7000000123' && r.payload?.x === undefined, JSON.stringify(r))
await as(PLAYER, () => db.query(`update public.tasks set created_by = $2, kind = null, payload = null where id = $1`, [pov.id, PLAYER]))
r = await read(pov.id)
check('assignee cannot change created_by, kind or payload', r.created_by === COACH && r.kind === 'pov_request' && r.payload?.matchId === 'EUW1_7000000123', JSON.stringify(r))
await as(PLAYER, () => db.query(`update public.tasks set status = 'done' where id = $1`, [t1.id]))
check('assignee can still change status', (await read(t1.id)).status === 'done')
await db.query(`update public.tasks set status = 'open' where id = $1`, [t1.id])
await db.query(`update public.tasks set discord_reminded_at = now() where id = $1`, [t1.id])
check('the service role (not authenticated) can write discord_reminded_at', (await read(t1.id)).discord_reminded_at !== null)

section('mark_task_opened')
const coachTask = (await as(MANAGER, () => one(`insert into public.tasks (group_id, title, assignee_id) values ($1, 'coach task', $2) returning id`, [G, COACH]))).id
await as(PLAYER, () => db.query('select public.mark_task_opened($1)', [coachTask]))
check('does not mark another assignee\'s task', (await read(coachTask)).opened_at === null)
await as(PLAYER, () => db.query('select public.mark_task_opened($1)', [t1.id]))
const opened = (await read(t1.id)).opened_at
check('marks the caller\'s own task', opened !== null)
await as(PLAYER, () => db.query('select public.mark_task_opened($1)', [t1.id]))
check('keeps the first opening', String((await read(t1.id)).opened_at) === String(opened))
check('anon cannot call it', (await fails(async () => { await db.exec('set role anon'); try { await db.query('select public.mark_task_opened($1)', [t1.id]) } finally { await db.exec('reset role') } })) !== null)

section('request_review')
const ask = (user, group, match, msg = 'look at 12:30') => as(user, async () => (await one('select public.request_review($1, $2, $3, $4) as n', [group, match, 'Game 1', msg])).n)
check('a coach (not a player) is refused', (await fails(() => ask(COACH, G, 'EUW1_7000000100'))) !== null)
check('a manager (not a player) is refused', (await fails(() => ask(MANAGER, G, 'EUW1_7000000100'))) !== null)
check('a non-member is refused', (await fails(() => ask(OUTSIDER, G, 'EUW1_7000000100'))) !== null)
for (const m of ['euw1_100', 'EUW1-100', 'EUW1_12', "EUW1_7000000100' or 1=1", '', 'EUW1_7000000100/x']) check(`match id ${JSON.stringify(m)} refused`, (await fails(() => ask(PLAYER, G, m))) !== null)
check('null match id refused', (await fails(() => ask(PLAYER, G, null))) !== null)
check('empty message refused', (await fails(() => ask(PLAYER, G, 'EUW1_7000000100', '   '))) !== null)
const n1 = await ask(PLAYER, G, 'EUW1_7000000100')
const created = (await db.query(`select assignee_id, created_by, kind, payload from public.tasks where kind = 'review_request' and group_id = $1`, [G])).rows
check('one task per coach (G has one coach)', n1 === 1 && created.length === 1 && created[0].assignee_id === COACH, JSON.stringify(created))
check('the task is created by the player, with the game in its payload', created[0]?.created_by === PLAYER && created[0]?.payload?.matchId === 'EUW1_7000000100' && created[0]?.payload?.playerId === PLAYER)
// A second coach through staff_roles: two tasks per request.
const COACH2 = u(9)
await db.query('insert into auth.users (id) values ($1)', [COACH2])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'coach', 'Coach2')`, [G, COACH2])
check('two coaches: two tasks', (await ask(PLAYER, G, 'EUW1_7000000101')) === 2)
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, COACH2])
const n2 = await ask(PLAYER3, G2, 'EUW1_7000000200')
const g2Tasks = (await db.query(`select assignee_id from public.tasks where kind = 'review_request' and group_id = $1`, [G2])).rows
check('no coach: one task for the owner', n2 === 1 && g2Tasks.length === 1 && g2Tasks[0].assignee_id === OWNER2, JSON.stringify(g2Tasks))
check('owner who does not play is refused', (await fails(() => ask(OWNER, G, 'EUW1_7000000100'))) !== null)
await db.query(`update public.group_members set also_plays = true where group_id = $1 and user_id = $2`, [G, OWNER])
check('owner who also plays is accepted', (await fails(() => ask(OWNER, G, 'EUW1_7000000102'))) === null)
// The cap: PLAYER has 2 open requests so far (EUW1_7000000100, EUW1_7000000101), each counting once per coach task.
const openOf = async (user, group) => Number((await one(`select count(*) as n from public.tasks where group_id = $1 and created_by = $2 and kind = 'review_request' and status = 'open'`, [group, user])).n)
let capErr = null
while ((await openOf(PLAYER, G)) < 10) { capErr = await fails(() => ask(PLAYER, G, 'EUW1_7000000103')); if (capErr) break }
check('up to 10 open requests accepted', capErr === null && (await openOf(PLAYER, G)) === 10, capErr ?? '')
const eleventh = await fails(() => ask(PLAYER, G, 'EUW1_7000000104'))
check('the 11th open request is refused', eleventh !== null && /too many/.test(eleventh), eleventh ?? 'accepted')
await db.query(`update public.tasks set status = 'done' where id = (select id from public.tasks where created_by = $1 and kind = 'review_request' and status = 'open' limit 1)`, [PLAYER])
check('closing one frees a slot', (await fails(() => ask(PLAYER, G, 'EUW1_7000000105'))) === null)
check('anon cannot call it', (await fails(async () => { await db.exec('set role anon'); try { await db.query('select public.request_review($1, $2, $3, $4)', [G, 'EUW1_1', 'x', 'y']) } finally { await db.exec('reset role') } })) !== null)

section('game_vod_links')
const pov2 = (await as(COACH, () => one(`insert into public.tasks (group_id, title, assignee_id, kind, payload) values ($1, 'POV 2', $2, 'pov_request', '{"matchId":"EUW1_7000000999"}') returning id`, [G, PLAYER]))).id
const pov3 = (await as(COACH, () => one(`insert into public.tasks (group_id, title, assignee_id, kind, payload) values ($1, 'POV for P2', $2, 'pov_request', '{"matchId":"EUW1_7000000123"}') returning id`, [G, PLAYER2]))).id
check('the player inserts their own link', (await fails(() => as(PLAYER, () => db.query(`insert into public.game_vod_links (match_id, youtube_video_id, video_offset_sec) values ('EUW1_7000000123', 'dQw4w9WgXcQ', 3.5)`)))) === null)
check('the link closes their open POV request of that match', (await read(pov.id)).status === 'done')
check('not their POV request of another match', (await read(pov2)).status === 'open')
check('not another player\'s POV request of that match', (await read(pov3)).status === 'open')
check('the player cannot write a row for someone else', (await fails(() => as(PLAYER, () => db.query(`insert into public.game_vod_links (user_id, match_id, youtube_video_id) values ($1, 'EUW1_7000000007', 'dQw4w9WgXcQ')`, [PLAYER2])))) !== null)
check('nor update someone else\'s row', (await as(PLAYER2, () => db.query(`update public.game_vod_links set youtube_video_id = 'aaaaaaaaaaa' where user_id = $1 returning 1`, [PLAYER]))).rows.length === 0)
check('a bad video id is refused', (await fails(() => as(PLAYER, () => db.query(`insert into public.game_vod_links (match_id, youtube_video_id) values ('EUW1_7000000008', 'https://x')`)))) !== null)
const staffSees = async (user) => (await as(user, () => db.query('select 1 from public.game_vod_links where user_id = $1', [PLAYER]))).rows.length === 1
await db.query(`insert into public.group_sharing (group_id, user_id, share_reviews) values ($1, $2, true) on conflict (group_id, user_id) do update set share_reviews = true`, [G, PLAYER])
check('staff reads it while share_reviews is on', await staffSees(COACH))
check('a teammate does not read it', !(await staffSees(PLAYER2)))
check('staff of another group does not read it', !(await staffSees(OWNER2)))
await db.query(`update public.group_sharing set share_reviews = false where group_id = $1 and user_id = $2`, [G, PLAYER])
check('staff does not read it once share_reviews is off', !(await staffSees(COACH)))
await db.query(`delete from public.group_sharing where group_id = $1 and user_id = $2`, [G, PLAYER])
check('staff does not read it without a sharing row', !(await staffSees(COACH)))
check('the player reads their own row', await staffSees(PLAYER))
check('the update path also closes POV requests', (await fails(() => as(PLAYER, () => db.query(`insert into public.game_vod_links (match_id, youtube_video_id) values ('EUW1_7000000999', 'dQw4w9WgXcQ')`)))) === null
  && (await read(pov2)).status === 'done')

// ── 4. Rollbacks ────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollbacks')
for (const f of [M3, M2, M1]) {
  const e = await fails(() => db.exec(rollbackOf(f)))
  check(`rollback of ${f} passes`, e === null, e)
  check(`rollback of ${f} re-runs`, (await fails(() => db.exec(rollbackOf(f)))) === null)
}
check('after rollback 3: v7 refused again', (await writeSummary(7)) === false)
check('after rollback 2: the tasks columns are gone', Number((await one(`select count(*) as n from information_schema.columns where table_schema = 'public' and table_name = 'tasks'
  and column_name in ('kind', 'payload', 'opened_at', 'discord_reminded_at')`)).n) === 0)
check('after rollback 2: game_vod_links is gone', (await one(`select to_regclass('public.game_vod_links') as t`)).t === null)
check('after rollback 2: the review requests remain as tasks', Number((await one(`select count(*) as n from public.tasks where title like 'Review demandée%'`)).n) > 0)
check('after rollback 1: bucket and function are gone', (await one(`select (select count(*) from storage.buckets where id = 'award-cards') as b, to_regprocedure('private.can_write_award_card(text)') as f`)).b === 0
  && (await one(`select to_regprocedure('private.can_write_award_card(text)') as f`)).f === null)
for (const f of [M1, M2, M3]) { const e = await apply(f); check(`${f} re-applies after its rollback`, e === null, e) }
check('v7 accepted again', (await writeSummary(7)) === true)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
