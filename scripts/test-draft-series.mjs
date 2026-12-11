#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261212110000_draft_series.sql (Drafter Ascend, lot 2: the series table, the draft_log
 * columns, create_draft_series, draft_member_check, set_draft_holder) and of its rollback, on a throw-away Postgres
 * (PGlite 0.3.16) rebuilt from every migration before it, the structures lot included. Never connects to production.
 *
 * Usage: node scripts/test-draft-series.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIG_FILE = '20261212110000_draft_series.sql'
const MIG = forPglite(readFileSync(join(migDir, MIG_FILE), 'utf-8'))
const PURGE = forPglite(readFileSync(join(migDir, '20261212110100_draft_series_purge.sql'), 'utf-8'))
const PURGE_ON = forPglite(readFileSync(join(migDir, '20261212110400_draft_series_purge_on.sql'), 'utf-8'))
const CTX = forPglite(readFileSync(join(migDir, '20261212110300_draft_series_context.sql'), 'utf-8'))
const RB_CTX = readFileSync(join(repo, 'supabase/rollback/20261212110300_rollback.sql'), 'utf-8')
const RB_PURGE = readFileSync(join(repo, 'supabase/rollback/20261212110100_rollback.sql'), 'utf-8')
const RB_ON = readFileSync(join(repo, 'supabase/rollback/20261212110400_rollback.sql'), 'utf-8')
const RB = readFileSync(join(repo, 'supabase/rollback/20261212110000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIG_FILE))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
const service = (fn) => as(null, fn, 'service_role')
const anon = (fn) => as(null, fn, 'anon')
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const COACH = id(1), PLAYER = id(2), MANAGER = id(3), UNCONF = id(4), OUTSIDER = id(5), OTHER_OWNER = id(6), ADMIN = id(7), PLAYER2 = id(8)
const USERS = [COACH, PLAYER, MANAGER, UNCONF, OUTSIDER, OTHER_OWNER, ADMIN, PLAYER2]
for (const u of USERS) await db.query('insert into auth.users (id, email_confirmed_at) values ($1, $2)', [u, u === UNCONF ? null : new Date().toISOString()])
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])

const G = id(100), G2 = id(101)
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Ascend Test', $2), ($3, 'Autre Equipe', $4)`, [G, COACH, G2, OTHER_OWNER])
const member = (g, u, roles) => db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, u, roles])
await member(G, COACH, ['coach'])
await member(G, PLAYER, ['starter'])
await member(G, PLAYER2, ['sub'])
await member(G, MANAGER, ['manager'])
await member(G, UNCONF, ['starter'])
await member(G2, OTHER_OWNER, ['coach'])

const event = async (g, kind, by) => (await one(
  `insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
   values ($1, $2, 'E', now() + interval '1 day', now() + interval '1 day 2 hours', $3) returning id`, [g, kind, by])).id
const SCRIM = await event(G, 'scrim', COACH)
const TOURN = await event(G, 'tournament', COACH)
const REST = await event(G, 'rest', COACH)
const OTHER_SCRIM = await event(G2, 'scrim', OTHER_OWNER)

// A draft_log row that exists before the migration.
await db.query(`insert into public.draft_log (group_id, source, played_at, side, created_by) values ($1, 'manual', now(), 'blue', $2)`, [G, COACH])

const OPT = { format: 'bo3', fearless: 'complet', sideAGame1: 'blue', teamBName: 'Rivals' }
const create = (user, ev, opts = OPT) => as(user, () => one('select public.create_draft_series($1, $2::jsonb) as r', [ev, JSON.stringify(opts)]))
const nSeries = async () => (await one('select count(*)::int as n from public.draft_series')).n

section('Migration')
await db.exec(MIG)
check('applies on the baseline with the structures lot', true)
check('re-running it changes nothing', (await fails(() => db.exec(MIG))) === null)
check('the existing draft_log row is untouched, both new columns null',
  (await one('select count(*)::int as n from public.draft_log where series_id is null and game_number is null')).n === 1)
check('every new definer function pins search_path',
  (await one(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public', 'private') and p.prosecdef
       and p.proname in ('is_confirmed_group_member', 'create_draft_series', 'draft_member_check', 'set_draft_holder')
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).n === 0)

section('Who may create (confirmed e-mail, member of the event\'s group, any role)')
const before = await nSeries()
const asNon = await fails(() => create(OUTSIDER, SCRIM))
check('an account that is not in the group creates nothing (FORBIDDEN)', /FORBIDDEN/.test(asNon ?? ''), asNon)
const asUnconf = await fails(() => create(UNCONF, SCRIM))
check('a member whose e-mail is not confirmed creates nothing (FORBIDDEN)', /FORBIDDEN/.test(asUnconf ?? ''), asUnconf)
const asOther = await fails(() => create(OTHER_OWNER, SCRIM))
check('a member of another group cannot use this group\'s event (same answer)', /FORBIDDEN/.test(asOther ?? ''), asOther)
const asAdmin = await fails(() => create(ADMIN, SCRIM))
check('an app admin who is not a member creates nothing', /FORBIDDEN/.test(asAdmin ?? ''), asAdmin)
check('an unknown event gives the same answer', /FORBIDDEN/.test((await fails(() => create(COACH, id(999)))) ?? ''))
check('an anonymous caller cannot even call it', /permission denied/i.test((await fails(() => anon(() => db.query('select public.create_draft_series($1, $2::jsonb)', [SCRIM, JSON.stringify(OPT)])))) ?? ''))
check('no series was created by any of them', (await nSeries()) === before)

const byPlayer = await create(PLAYER, SCRIM)
check('a confirmed player creates a series', byPlayer.r.id && byPlayer.r.holderUid === PLAYER, byPlayer.r)
check('the id has the shape the worker accepts', /^[A-Za-z0-9_-]{16}$/.test(byPlayer.r.id), byPlayer.r.id)
const row = await one('select * from public.draft_series where id = $1', [byPlayer.r.id])
check('the row links the group, the event and the session, and names both teams',
  row.team_a_group_id === G && row.event_id === SCRIM && row.session_id !== null && row.team_a_name === 'Ascend Test' && row.team_b_name === 'Rivals' && row.team_b_group_id === null && row.status === 'open', row)
check('defaults: timer 30 s, penalties off, caller is created_by and holder A',
  row.timer_sec === 30 && row.penalties_proposed === false && row.created_by === PLAYER && row.holder_a_user_id === PLAYER && row.holder_b_user_id === null)
const byStaff = await create(MANAGER, TOURN, { ...OPT, format: 'libre', games: 4, fearless: 'souple', timerSec: null, penaltiesProposed: true, sideAGame1: 'red' })
check('a confirmed staff member creates one for a tournament, free format, no timer',
  (await one('select format, games, timer_sec, fearless, penalties_proposed, side_a_game1 from public.draft_series where id = $1', [byStaff.r.id]))?.games === 4)
check('a sub (any role) can create too', !!(await create(PLAYER2, SCRIM)).r.id)

section('Options are checked by the server')
const bad = async (label, opts, ev = SCRIM) => check(label, /INVALID_/.test((await fails(() => create(COACH, ev, opts))) ?? ''))
await bad('unknown format', { ...OPT, format: 'bo7' })
await bad('free format needs games', { ...OPT, format: 'libre' })
await bad('free format: 8 games', { ...OPT, format: 'libre', games: 8 })
await bad('games with a fixed format', { ...OPT, games: 3 })
await bad('timer 19', { ...OPT, timerSec: 19 })
await bad('timer 61', { ...OPT, timerSec: 61 })
await bad('timer as text', { ...OPT, timerSec: '30' })
await bad('unknown fearless', { ...OPT, fearless: 'total' })
await bad('side missing', { format: 'bo3', fearless: 'complet', teamBName: 'X' })
await bad('team name empty', { ...OPT, teamBName: '' })
await bad('team name over 40', { ...OPT, teamBName: 'x'.repeat(41) })
await bad('team name with markup', { ...OPT, teamBName: '<b>x</b>' })
await bad('extra key', { ...OPT, holderUid: PLAYER })
await bad('penalties not a boolean', { ...OPT, penaltiesProposed: 'yes' })
await bad('a rest event is not a scrim or a tournament', OPT, REST)
check('nothing of that was stored', (await nSeries()) === 3, await nSeries())

section('Daily cap: 20 per group')
for (let i = 0; i < 17; i++) await create(COACH, SCRIM)
check('20 series today for the group', (await one('select count(*)::int as n from public.draft_series where team_a_group_id = $1', [G])).n === 20)
const over = await fails(() => create(COACH, SCRIM))
check('the 21st is refused (DAILY_LIMIT)', /DAILY_LIMIT/.test(over ?? ''), over)
check('… for every member of the group', /DAILY_LIMIT/.test((await fails(() => create(PLAYER, TOURN))) ?? ''))
check('another group is not affected', !!(await create(OTHER_OWNER, OTHER_SCRIM)).r.id)
await db.query(`update public.draft_series set created_at = created_at - interval '2 days' where team_a_group_id = $1 and id in (select id from public.draft_series where team_a_group_id = $1 limit 5)`, [G])
check('series from earlier days do not count', !!(await create(COACH, SCRIM)).r.id)

section('draft_member_check (the caller\'s own JWT)')
const S = byPlayer.r.id
const chk = (user, series, team) => as(user, async () => (await one('select public.draft_member_check($1, $2) as r', [series, team])).r)
check('a confirmed member of group A: true for A', (await chk(PLAYER, S, 'A')) === true)
check('the manager too (any role)', (await chk(MANAGER, S, 'A')) === true)
check('an unconfirmed member: false', (await chk(UNCONF, S, 'A')) === false)
check('a non-member: false', (await chk(OUTSIDER, S, 'A')) === false)
check('a member of another group: false', (await chk(OTHER_OWNER, S, 'A')) === false)
check('an app admin who is not a member: false', (await chk(ADMIN, S, 'A')) === false)
check('camp B has no group yet: false for everyone', (await chk(PLAYER, S, 'B')) === false)
check('an unknown series: false', (await chk(PLAYER, 'doesnotexist12345', 'A')) === false)
check('an unknown team: false', (await chk(PLAYER, S, 'C')) === false)
check('anonymous cannot call it', /permission denied/i.test((await fails(() => anon(() => db.query(`select public.draft_member_check($1, 'A')`, [S])))) ?? ''))
// Camp B bound to a group later (spec 7): the check answers for the group of that team.
await db.query('update public.draft_series set team_b_group_id = $1 where id = $2', [G2, S])
check('with a group on camp B: its member passes for B only', (await chk(OTHER_OWNER, S, 'B')) === true && (await chk(OTHER_OWNER, S, 'A')) === false && (await chk(PLAYER, S, 'B')) === false)
await db.query('update public.draft_series set team_b_group_id = null where id = $1', [S])

section('set_draft_holder (the worker, service role)')
const hold = (user, fn) => as(user, fn)
check('the browser cannot call it', /permission denied/i.test((await fails(() => hold(PLAYER, () => db.query('select public.set_draft_holder($1, $2)', [S, PLAYER2])))) ?? ''))
check('nor can an anonymous caller', /permission denied/i.test((await fails(() => anon(() => db.query('select public.set_draft_holder($1, $2)', [S, PLAYER2])))) ?? ''))
await service(() => db.query('select public.set_draft_holder($1, $2)', [S, PLAYER2]))
check('the service role moves the holder to a confirmed member', (await one('select holder_a_user_id as h from public.draft_series where id = $1', [S])).h === PLAYER2)
check('… not to an unconfirmed one', /NOT_A_MEMBER/.test((await fails(() => service(() => db.query('select public.set_draft_holder($1, $2)', [S, UNCONF])))) ?? ''))
check('… not to a captain of the other team or any outsider', /NOT_A_MEMBER/.test((await fails(() => service(() => db.query('select public.set_draft_holder($1, $2)', [S, OUTSIDER])))) ?? ''))
check('… not on an unknown series', /NOT_FOUND/.test((await fails(() => service(() => db.query('select public.set_draft_holder($1, $2)', ['doesnotexist12345', PLAYER])))) ?? ''))
await db.query(`update public.draft_series set status = 'ended', ended_at = now() where id = $1`, [S])
check('… not once the series has ended', /SERIES_ENDED/.test((await fails(() => service(() => db.query('select public.set_draft_holder($1, $2)', [S, PLAYER])))) ?? ''))
await db.query(`update public.draft_series set status = 'open', ended_at = null where id = $1`, [S])

section('Row security: members read, nobody writes from the app')
const seen = (user) => as(user, async () => (await one('select count(*)::int as n from public.draft_series where team_a_group_id = $1', [G])).n)
check('a confirmed member of the group reads the series', (await seen(PLAYER)) === 21)
check('an unconfirmed member reads none', (await seen(UNCONF)) === 0)
check('an outsider reads none', (await seen(OUTSIDER)) === 0)
check('another group reads none of them', (await seen(OTHER_OWNER)) === 0)
check('anonymous cannot read', /permission denied/i.test((await fails(() => anon(() => db.query('select * from public.draft_series')))) ?? ''))
const w = (sql, params) => fails(() => as(COACH, () => db.query(sql, params)))
check('no direct insert', /permission denied/i.test((await w(`insert into public.draft_series (id, team_a_group_id, format, fearless, side_a_game1, team_a_name, team_b_name)
  values ('abcdefgh12345678', $1, 'bo1', 'aucun', 'blue', 'a', 'b')`, [G])) ?? ''))
check('no direct update (the holder cannot be forged)', /permission denied/i.test((await w(`update public.draft_series set holder_a_user_id = $1`, [COACH])) ?? ''))
check('no direct delete', /permission denied/i.test((await w(`delete from public.draft_series`)) ?? ''))
// (the stand-in service_role has no BYPASSRLS, Supabase's has: the later lots' writes are made as the owner here)
await db.query(`insert into public.draft_series_games (series_id, game_number, side_a, match_id, winner) values ($1, 1, 'blue', 'EUW1_123', 'A')`, [S])
check('games are read by members', (await as(PLAYER, async () => (await one('select count(*)::int as n from public.draft_series_games')).n)) === 1)
check('games are hidden from outsiders', (await as(OUTSIDER, async () => (await one('select count(*)::int as n from public.draft_series_games')).n)) === 0)
check('no direct write to games', /permission denied/i.test((await w(`insert into public.draft_series_games (series_id, game_number, side_a) values ($1, 2, 'red')`, [S])) ?? ''))
check('a match id cannot be recorded twice in a series', /duplicate key|unique/i.test((await fails(() => db.query(`insert into public.draft_series_games (series_id, game_number, side_a, match_id) values ($1, 2, 'red', 'EUW1_123')`, [S]))) ?? ''))

section('draft_log: series_id and game_number')
const fileGame = (sid, n, by = COACH) => as(by, () => db.query(
  `insert into public.draft_log (group_id, source, played_at, side, created_by, series_id, game_number) values ($1, 'scrim', now(), 'blue', $2, $3, $4)`, [G, by, sid, n]))
await fileGame(S, 1)
check('the staff files a game under its series', (await one('select count(*)::int as n from public.draft_log where series_id = $1', [S])).n === 1)
check('the same game of the same series cannot be filed twice', /duplicate key|unique/i.test((await fails(() => fileGame(S, 1))) ?? ''))
check('game_number 8 is refused', /check/i.test((await fails(() => fileGame(S, 8))) ?? ''))
check('an unknown series id is refused (foreign key)', /foreign key/i.test((await fails(() => fileGame('nope1234nope1234', 1))) ?? ''))
check('a player (not staff) still cannot write the log', (await fails(() => fileGame(S, 2, PLAYER))) !== null)
check('rows without a series are still allowed, any number of them',
  (await fails(() => db.query(`insert into public.draft_log (group_id, source, played_at, side) values ($1, 'manual', now(), 'red'), ($1, 'manual', now(), 'red')`, [G]))) === null)
await db.query('delete from public.draft_series where id = $1', [S])
check('deleting a series keeps its log row, unlinked (on delete set null)', (await one(`select count(*)::int as n from public.draft_log where source = 'scrim' and series_id is null`)).n === 1)

section('Context of the room: the event and the players of team A (20261212110300)')
await db.exec(CTX)
check('the context migration applies, and twice', (await fails(() => db.exec(CTX))) === null)
const roster = (name, role, status, extra = {}) => db.query(
  `insert into public.team_rosters (group_id, display_name, ign, tag_line, puuid, role, status, created_by) values ($1, $2, $3, 'EUW', 'secret-puuid', $4, $5, $6)`, [G, name, extra.ign ?? 'SecretIgn', role, status, COACH])
await roster('Sup', 'SUPPORT', 'starter'); await roster('Top', 'TOP', 'starter'); await roster('Adc', 'ADC', 'starter')
await roster('Mid', 'MID', 'starter'); await roster('Jgl', 'JUNGLE', 'starter'); await roster('Bench', 'TOP', 'substitute'); await roster('Tryout', 'MID', 'trial')
const CS = 'ctxSeries12345678'
await db.query(`insert into public.draft_series (id, team_a_group_id, event_id, holder_a_user_id, format, fearless, side_a_game1, team_a_name, team_b_name) values ($1, $2, $3, $4, 'bo1', 'aucun', 'blue', 'a', 'b')`, [CS, G, SCRIM, PLAYER])
const ctx = (user, series = CS) => as(user, async () => (await one('select public.draft_series_context($1) as r', [series])).r)
const c1 = await ctx(PLAYER)
check('a confirmed member gets the event: kind, title and date', c1.event.kind === 'scrim' && c1.event.title === 'E' && !!c1.event.startsAt, c1.event)
check('… and the players in lane order, starters first, then the bench, and no tryout',
  JSON.stringify(c1.teamA.map((p) => p.name + ':' + p.lane + ':' + p.status)) === JSON.stringify(['Top:TOP:starter', 'Jgl:JUNGLE:starter', 'Mid:MID:starter', 'Adc:ADC:starter', 'Sup:SUPPORT:starter', 'Bench:TOP:substitute']), c1.teamA)
check('the players carry a name, a lane and a status only (no Riot ID, no tag, no puuid)', c1.teamA.every((p) => Object.keys(p).sort().join() === 'lane,name,status') && !JSON.stringify(c1).includes('Secret'))
check('there is nothing about the opponent', !('teamB' in c1))
for (const [who, label] of [[UNCONF, 'an unconfirmed member'], [OUTSIDER, 'an outsider'], [OTHER_OWNER, 'a member of another group'], [ADMIN, 'an app admin who is not a member']]) {
  check(label + ' is refused (FORBIDDEN)', /FORBIDDEN/.test((await fails(() => ctx(who))) ?? ''))
}
check('an unknown series gives the same answer', /FORBIDDEN/.test((await fails(() => ctx(PLAYER, 'doesnotexist12345'))) ?? ''))
check('anonymous cannot call it', /permission denied/i.test((await fails(() => anon(() => db.query('select public.draft_series_context($1)', [CS])))) ?? ''))
await db.query('delete from public.calendar_events where id = $1', [SCRIM])
check('once the event is deleted the context still answers, without the event', (await ctx(PLAYER)).event === null)
await db.query('delete from public.draft_series where id = $1', [CS])

section('Retention: abandoned series are purged after 7 days (20261212110100 and 20261212110400)')
await db.exec(PURGE)
check('the purge migration applies, and twice', (await fails(() => db.exec(PURGE))) === null)
const mk = async (status, ageDays) => (await one(
  `insert into public.draft_series (id, team_a_group_id, format, fearless, side_a_game1, team_a_name, team_b_name, status, created_at)
   values (translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_'), $1, 'bo1', 'aucun', 'blue', 'a', 'b', $2, now() - make_interval(days => $3)) returning id`, [G, status, ageDays])).id
const oldOpen = await mk('open', 8), freshOpen = await mk('open', 6), oldEnded = await mk('ended', 30)
await db.query(`insert into public.draft_series_games (series_id, game_number, side_a) values ($1, 1, 'blue')`, [oldOpen])
await db.query(`insert into public.draft_log (group_id, source, played_at, side, series_id, game_number) values ($1, 'scrim', now(), 'blue', $2, 1)`, [G, oldOpen])
check('the purge is OFF by default: it deletes nothing', (await service(async () => (await one('select public.run_draft_series_purge() as n')).n)) === 0 && !!(await one('select 1 as x from public.draft_series where id = $1', [oldOpen])))
check('the browser cannot run it', /permission denied/i.test((await fails(() => as(COACH, () => db.query('select public.run_draft_series_purge()')))) ?? ''))
await db.exec(PURGE_ON)
const n = await service(async () => (await one('select public.run_draft_series_purge() as n')).n)
check('ON: it deletes the series still open after 7 days (one here)', n === 1, n)
check('… and only that one: the recent open series and the ended one stay',
  !(await one('select 1 as x from public.draft_series where id = $1', [oldOpen])) && !!(await one('select 1 as x from public.draft_series where id = $1', [freshOpen])) && !!(await one('select 1 as x from public.draft_series where id = $1', [oldEnded])))
check('its games go with it', (await one('select count(*)::int as n from public.draft_series_games where series_id = $1', [oldOpen])).n === 0)
check('the journal row filed from it stays, unlinked', (await one(`select count(*)::int as n from public.draft_log where series_id is null and game_number = 1 and source = 'scrim'`)).n >= 1)
check('a second run deletes nothing more', (await service(async () => (await one('select public.run_draft_series_purge() as n')).n)) === 0)
const openBefore = (await one("select count(*)::int as n from public.draft_series where status = 'open'")).n
const edge = await service(async () => (await one(`select public.run_draft_series_purge(now() + interval '8 days') as n`)).n)
check('a series is purged once it is over 7 days old (the test clock moved 8 days): every open one, the ended one stays', edge === openBefore && !!(await one('select 1 as x from public.draft_series where id = $1', [oldEnded])), [edge, openBefore])
await db.exec(RB_ON)
check('rollback of the switch: back to OFF', (await service(async () => (await one(`select public.run_draft_series_purge(now() + interval '60 days') as n`)).n)) === 0)
await db.exec(RB_CTX)
check('rollback of the context: the function is gone', !(await one(`select to_regprocedure('public.draft_series_context(text)') as f`)).f)
await db.exec(RB_PURGE)
check('rollback of the purge: the function is gone, and it can run twice', !(await one(`select to_regprocedure('public.run_draft_series_purge(timestamptz)') as f`)).f && (await fails(() => db.exec(RB_PURGE))) === null)

section('Rollback')
await db.exec(RB)
const left = await one(`select
  to_regclass('public.draft_series') a, to_regclass('public.draft_series_games') b,
  to_regprocedure('public.create_draft_series(uuid,jsonb)') c, to_regprocedure('public.draft_member_check(text,text)') d,
  to_regprocedure('public.set_draft_holder(text,uuid)') e, to_regprocedure('private.is_confirmed_group_member(uuid,uuid)') f,
  (select count(*)::int from information_schema.columns where table_name = 'draft_log' and column_name in ('series_id', 'game_number')) g`)
check('tables, functions and the two columns are gone', !left.a && !left.b && !left.c && !left.d && !left.e && !left.f && left.g === 0, left)
check('the draft_log rows stay', (await one('select count(*)::int as n from public.draft_log')).n >= 3)
check('the rollback can run twice', (await fails(() => db.exec(RB))) === null)
check('the migration applies again after the rollback', (await fails(() => db.exec(MIG))) === null)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
