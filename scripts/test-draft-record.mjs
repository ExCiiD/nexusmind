#!/usr/bin/env node
/**
 * Check of the migrations of lots 5 and 6 of the Drafter Ascend, on a throw-away Postgres (PGlite 0.3.16) rebuilt from every
 * migration before them. Never connects to production.
 *   20261212130000_draft_game_ended_trigger.sql (+ _on): the pg_net call when a game is filed, with stand-ins for pg_net
 *   and the Vault (neither exists in PGlite).
 *   20261212130200_draft_record.sql: draft_log.actions, its validator, record_draft_series.
 * Usage: node scripts/test-draft-record.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const FIRST = '20261212130000_draft_game_ended_trigger.sql'
const mig = (f) => forPglite(readFileSync(join(migDir, f), 'utf-8'))
const rb = (f) => readFileSync(join(repo, 'supabase/rollback', f), 'utf-8')
const TRIGGER = mig(FIRST)
const TRIGGER_ON = mig('20261212130100_draft_game_ended_trigger_on.sql')
const RECORD = mig('20261212130200_draft_record.sql')
const IMPORT = mig('20261212140000_draft_log_import.sql')
const ROSTER = mig('20261212150000_draft_record_roster.sql')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail).slice(0, 300)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < FIRST))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const COACH = id(1), PLAYER = id(2), OTHER_OWNER = id(6)
for (const u of [COACH, PLAYER, OTHER_OWNER]) await db.query('insert into auth.users (id, email_confirmed_at) values ($1, now())', [u])
const G = id(100), G2 = id(101)
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Ascend Test', $2), ($3, 'Autre Equipe', $4)`, [G, COACH, G2, OTHER_OWNER])
const member = (g, u, roles) => db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, u, roles])
await member(G, COACH, ['coach']); await member(G, PLAYER, ['starter']); await member(G2, OTHER_OWNER, ['coach'])
const event = async (g, kind, by) => (await one(
  `insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
   values ($1, $2, 'E', now() + interval '1 day', now() + interval '1 day 2 hours', $3) returning id`, [g, kind, by])).id
const SCRIM = await event(G, 'scrim', COACH)
const TOURN = await event(G, 'tournament', COACH)
const OTHER_SCRIM = await event(G2, 'scrim', OTHER_OWNER)
const sessionOf = async (ev) => (await one('select id from public.team_sessions where calendar_event_id = $1', [ev])).id
const S_SCRIM = await sessionOf(SCRIM), S_TOURN = await sessionOf(TOURN), S_OTHER = await sessionOf(OTHER_SCRIM)

// Series are written by the owner here (the daily cap and the RPC are lot 2's tests).
let seq = 0
const newSeries = async (ev, g, { status = 'open', session = null } = {}) => {
  const sid = `series${String(++seq).padStart(10, '0')}`
  await db.query(
    `insert into public.draft_series (id, team_a_group_id, event_id, session_id, holder_a_user_id, created_by, format, fearless, side_a_game1, team_a_name, team_b_name, status)
     values ($1, $2, $3, $4, $5, $5, 'bo3', 'complet', 'blue', 'Ascend Test', 'Rivals  FC', $6)`, [sid, g, ev, session, COACH, status])
  return sid
}

// ──────────────────────────────────────────────────────────────────────────── lot 5
section('Lot 5: the trigger')
// Stand-ins for what PGlite does not have: pg_net (records the calls) and the Vault.
await db.exec(`
  create schema if not exists net;
  create table public.test_net_calls (url text, headers jsonb, body jsonb);
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language plpgsql as $f$ begin
      if current_setting('test.net_fail', true) = '1' then raise exception 'net down'; end if;
      insert into public.test_net_calls values (url, headers, body); return 1; end $f$;
  create schema if not exists vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
`)
await db.exec(TRIGGER)
check('the trigger migration applies, and twice', (await fails(() => db.exec(TRIGGER))) === null)
const calls = async () => (await one('select count(*)::int as n from public.test_net_calls')).n
const lastCall = async () => (await all('select * from public.test_net_calls order by ctid desc limit 1'))[0]
const SERIES5 = await newSeries(SCRIM, G, { session: S_SCRIM })
const file = (session, match) => db.query('insert into public.team_session_games (session_id, match_id, reported_by) values ($1, $2, $3)', [session, match, PLAYER])
const SECRET = 'a'.repeat(40)
await db.query(`insert into vault.decrypted_secrets values ('draft_worker_url', 'https://draft.example.test'), ('draft_game_event_secret', $1)`, [SECRET])

await file(S_SCRIM, 'EUW1_100')
check('OFF by default: filing a game calls nothing', (await calls()) === 0)
await db.exec(TRIGGER_ON)
check('the switch applies, and twice', (await fails(() => db.exec(TRIGGER_ON))) === null)

await file(S_SCRIM, 'EUW1_101')
check('ON: a game filed in the series\' session calls the room once', (await calls()) === 1, await calls())
let c = await lastCall()
check('… at /v1/series/<id>/game-ended with the secret header and the match id only (result not known yet)',
  c.url === `https://draft.example.test/v1/series/${SERIES5}/game-ended` && c.headers['x-draft-secret'] === SECRET && c.body.matchId === 'EUW1_101' && !('winnerSide' in c.body), c)

await db.query(`update public.team_session_games set match_json = $1::jsonb where match_id = 'EUW1_101'`,
  [JSON.stringify({ metadata: { matchId: 'EUW1_101' }, info: { teams: [{ teamId: 100, win: false }, { teamId: 200, win: true }] } })])
c = await lastCall()
check('the fetched match calls it again with the winning side (red)', (await calls()) === 2 && c.body.winnerSide === 'red' && c.body.matchId === 'EUW1_101', c)
await db.query(`update public.team_session_games set match_json = '{}'::jsonb where match_id = 'EUW1_101'`)
await db.query(`update public.team_session_games set status = 'fetched' where match_id = 'EUW1_101'`)
check('a later change of the match or of another column calls nothing', (await calls()) === 2)
await db.query(`insert into public.team_session_games (session_id, match_id, reported_by, match_json) values ($1, 'EUW1_102', $2, $3::jsonb)`,
  [S_SCRIM, PLAYER, JSON.stringify({ metadata: { matchId: 'EUW1_102' }, info: { teams: [{ teamId: 100, win: true }, { teamId: 200, win: false }] } })])
check('a game filed with its match already in it carries the blue win', (await lastCall()).body.winnerSide === 'blue' && (await calls()) === 3, await calls())

await db.query(`insert into public.team_session_games (session_id, match_id, reported_by, match_json) values ($1, 'EUW1_120', $2, $3::jsonb)`,
  [S_SCRIM, PLAYER, JSON.stringify({ metadata: { matchId: 'EUW1_999' }, info: { teams: [{ teamId: 100, win: true }, { teamId: 200, win: false }] } })])
check('L5-1: a result is read only when the match says it is the row\'s match (a forged one is told without winner)',
  (await lastCall()).body.matchId === 'EUW1_120' && !('winnerSide' in (await lastCall()).body), await lastCall())
await file(S_SCRIM, 'live_1760000000000')
check('L5-2: the provisional id of a custom game is sent', (await lastCall()).body.matchId === 'live_1760000000000')
const before = await calls()
await file(S_SCRIM, 'ANYTHING_ELSE')
await file(S_SCRIM, 'EUW1_x1')
await file(S_SCRIM, 'live_abc')
check('L5-2: only a Riot match id or a provisional custom id is sent (the old free-form ids are not)', (await calls()) === before)
await file(S_TOURN, 'EUW1_103')
check('another session without a series: nothing', (await calls()) === before)
await file(S_OTHER, 'EUW1_104')
check('another group\'s session: nothing', (await calls()) === before)
await file(S_SCRIM, 'custom game 7')
await file(S_SCRIM, 'x'.repeat(65))
check('a match id the worker would refuse is not sent', (await calls()) === before)
await db.query(`update public.draft_series set status = 'ended' where id = $1`, [SERIES5])
await file(S_SCRIM, 'EUW1_105')
check('a series that is no longer open is not called', (await calls()) === before)
await db.query(`update public.draft_series set status = 'open' where id = $1`, [SERIES5])

await newSeries(SCRIM, G, { session: S_SCRIM })
await file(S_SCRIM, 'EUW1_106')
check('two open series of one session are both told', (await calls()) === before + 2)

await db.query(`update vault.decrypted_secrets set decrypted_secret = 'short' where name = 'draft_game_event_secret'`)
await file(S_SCRIM, 'EUW1_107')
check('a secret under 32 characters sends nothing', (await calls()) === before + 2)
await db.query(`update vault.decrypted_secrets set decrypted_secret = $1 where name = 'draft_game_event_secret'`, [SECRET])
await db.query(`update vault.decrypted_secrets set decrypted_secret = 'http://insecure.example.test' where name = 'draft_worker_url'`)
await file(S_SCRIM, 'EUW1_108')
check('a worker address that is not https sends nothing', (await calls()) === before + 2)
await db.query(`update vault.decrypted_secrets set decrypted_secret = 'https://draft.example.test' where name = 'draft_worker_url'`)
await db.query(`delete from vault.decrypted_secrets where name = 'draft_game_event_secret'`)
await file(S_SCRIM, 'EUW1_109')
check('no secret in the Vault sends nothing', (await calls()) === before + 2)
await db.query(`insert into vault.decrypted_secrets values ('draft_game_event_secret', $1)`, [SECRET])

await db.query(`select set_config('test.net_fail', '1', false)`)
const failMsg = await fails(() => file(S_SCRIM, 'EUW1_110'))
check('pg_net failing never fails the player\'s report', failMsg === null, failMsg)
check('… and the game row is there', !!(await one(`select 1 as x from public.team_session_games where match_id = 'EUW1_110'`)))
await db.query(`select set_config('test.net_fail', '0', false)`)

check('a browser cannot call the trigger function or read the switch',
  /permission denied/i.test((await fails(() => as(PLAYER, () => db.query('select private.draft_game_ended_enabled()')))) ?? ''))
check('winner of a match: none when nobody won, none for another team id',
  (await one(`select private.match_winner_side('{"info":{"teams":[{"teamId":100,"win":false},{"teamId":200,"win":false}]}}') as w`)).w === null
  && (await one(`select private.match_winner_side('{"info":{"teams":[{"teamId":300,"win":true}]}}') as w`)).w === null
  && (await one(`select private.match_winner_side('[]') as w`)).w === null)
check('every new definer function pins search_path',
  (await one(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname = 'private' and p.prosecdef and p.proname = 'notify_draft_game_ended'
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).n === 0)

await db.exec(rb('20261212130100_rollback.sql'))
const b2 = await calls()
await file(S_SCRIM, 'EUW1_111')
check('rollback of the switch: back to OFF', (await calls()) === b2)
await db.exec(rb('20261212130000_rollback.sql'))
check('rollback of the trigger: triggers and functions are gone, and it runs twice',
  (await one(`select count(*)::int as n from pg_trigger where tgname like 'draft_game_ended%'`)).n === 0
  && !(await one(`select to_regprocedure('private.notify_draft_game_ended()') as f`)).f
  && (await fails(() => db.exec(rb('20261212130000_rollback.sql')))) === null)
await db.exec(TRIGGER); await db.exec(TRIGGER_ON)
check('it applies again after the rollback', true)

// ──────────────────────────────────────────────────────────────────────────── lot 6
section('Lot 6: draft_log.actions and record_draft_series')
// A row the journal sync made before the series, and one on the other side.
await db.query(`insert into public.draft_log (group_id, match_id, source, played_at, patch, side, win, notes, our_picks, created_by)
  values ($1, 'EUW1_5001', 'flex', now() - interval '10 minutes', '16.24', 'blue', true, 'sync note', '[{"champion":"Old","role":"MID"}]', $2),
         ($1, 'EUW1_5003', 'flex', now() - interval '10 minutes', '16.24', 'red', false, null, '[]', $2)`, [G, COACH])
await db.exec(RECORD)
check('the migration applies, and twice', (await fails(() => db.exec(RECORD))) === null)
check('existing rows keep actions null',
  (await one('select count(*)::int as n from public.draft_log where actions is null')).n === 2)

const KINDS = ['ban', 'ban', 'ban', 'ban', 'ban', 'ban', 'pick', 'pick', 'pick', 'pick', 'pick', 'pick', 'ban', 'ban', 'ban', 'ban', 'pick', 'pick', 'pick', 'pick']
const SIDES = ['blue', 'red', 'blue', 'red', 'blue', 'red', 'blue', 'red', 'red', 'blue', 'blue', 'red', 'red', 'blue', 'red', 'blue', 'red', 'blue', 'blue', 'red']
const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
/** A valid game. Champions are `G<n>_<step>`: distinct, Data Dragon shaped. */
function game(n, sideA, winner, matchId, extra = {}) {
  const actions = KINDS.map((kind, i) => ({ step: i, kind, team: SIDES[i] === sideA ? 'us' : 'them', side: SIDES[i], champion: `G${n}x${i}`, auto: i % 7 === 3 }))
  const lanes = { A: [], B: [] }
  for (const a of actions) if (a.kind === 'pick') (a.team === 'us' ? lanes.A : lanes.B).push(a.champion)
  // the placement differs from the pick order (reversed), the lane is written on the pick entry
  lanes.A.reverse(); lanes.B.reverse()
  for (const a of actions) if (a.kind === 'pick') a.lane = LANES[(a.team === 'us' ? lanes.A : lanes.B).indexOf(a.champion)]
  return {
    n, sideA, winner, matchId, endedAt: '2026-12-12T10:11:12.345Z', patch: '16.24', lanes,
    actions: { actions, events: [{ after_step: 7, type: 'undo', team: 'us', champion: `G${n}x6` }, { after_step: 13, type: 'penalty', team: 'them' }] },
    notes: 'lanes non validées (adverse)', ...extra,
  }
}
const record = (series, games, role = 'service_role') => as(null, () => one('select public.record_draft_series($1, $2::jsonb) as r', [series, JSON.stringify(games)]), role)
const rowsOf = (series) => all('select * from public.draft_log where series_id = $1 order by game_number', [series])
const seriesStatus = async (s) => (await one('select status from public.draft_series where id = $1', [s])).status

const SERIES = await newSeries(SCRIM, G, { session: S_SCRIM })
const g1 = game(1, 'blue', 'A', 'EUW1_5001')
const g2 = game(2, 'red', 'B', null)
const g3 = game(3, 'blue', null, 'EUW1_5003')

check('a browser (authenticated) cannot call it', /permission denied/i.test((await fails(() => record(SERIES, [g1], 'authenticated'))) ?? ''))
check('anonymous cannot either', /permission denied/i.test((await fails(() => record(SERIES, [g1], 'anon'))) ?? ''))
check('an unknown series: NOT_FOUND', /NOT_FOUND/.test((await fails(() => record('nosuchseries1', [g1]))) ?? ''))

const rr = await record(SERIES, [g1, g2, g3])
check('a Bo3 is written: 2 new rows and 1 completed', rr.r.written === 2 && rr.r.completed === 1, rr.r)
const rows = await rowsOf(SERIES)
check('one journal row per game, numbered, linked to the series', rows.length === 3 && rows.map((r) => r.game_number).join() === '1,2,3', rows.map((r) => r.game_number))
const r1 = rows[0]
const sync = await one(`select id from public.draft_log where match_id = 'EUW1_5001'`)
check('game 1 COMPLETED the row the sync made (same id, no duplicate)', r1.id === sync.id && (await one(`select count(*)::int as n from public.draft_log where match_id = 'EUW1_5001'`)).n === 1)
check('… its source, patch and Riot result stay, the notes are appended', r1.source === 'flex' && r1.win === true && r1.notes.startsWith('sync note') && r1.notes.includes('lanes non validées'), r1)
check('… our picks carry the final lanes as roles, in lane order (placement, not pick order)',
  JSON.stringify(r1.our_picks.map((p) => p.role)) === JSON.stringify(LANES) && r1.our_picks[0].champion === g1.lanes.A[0] && r1.their_picks[4].champion === g1.lanes.B[4], r1.our_picks)
check('… bans in the order they were made, and the pick order is B1 R1 R2 B2 B3 R3 R4 B4 B5 R5',
  r1.our_bans.length === 5 && r1.their_bans.length === 5 && r1.our_bans[0] === 'G1x0' && r1.their_bans[0] === 'G1x1'
  && r1.pick_order.length === 10 && r1.pick_order[0] === 'G1x6' && r1.pick_order[9] === 'G1x19', [r1.our_bans, r1.pick_order])
check('… the exact sequence and events are stored', r1.actions.actions.length === 20 && r1.actions.events.length === 2 && r1.series_id === SERIES)
const r2 = rows[1]
check('game 2 (no match id) is a new row: source from the event, opponent, its key, result, date, side',
  r2.source === 'scrim' && r2.match_id === null && r2.opponent_name === 'Rivals  FC' && r2.opponent_key === 'rivals fc' && r2.win === false && r2.side === 'red'
  && new Date(r2.played_at).toISOString() === '2026-12-12T10:11:12.345Z' && r2.patch === '16.24' && r2.created_by === COACH, r2)
const r3 = rows[2]
check('game 3: the match id belongs to a row on the other side, so it is NOT touched and the game is written without it',
  r3.match_id === null && r3.win === null && r3.notes.includes('match_id non rapproché'), r3)
const other = await one(`select * from public.draft_log where match_id = 'EUW1_5003'`)
check('… the other row is as it was (no series, no actions)', other.series_id === null && other.actions === null && other.side === 'red')
check('the series is marked ended and its games are listed with their results',
  (await seriesStatus(SERIES)) === 'ended'
  && JSON.stringify((await all('select game_number, side_a, winner from public.draft_series_games where series_id = $1 order by 1', [SERIES])).map((r) => [r.game_number, r.side_a, r.winner]))
     === JSON.stringify([[1, 'blue', 'A'], [2, 'red', 'B'], [3, 'blue', null]]))

const count = async () => (await one('select count(*)::int as n from public.draft_log')).n
const nBefore = await count()
check('a SECOND write is refused (ALREADY_RECORDED) and changes nothing',
  /ALREADY_RECORDED/.test((await fails(() => record(SERIES, [g1, g2, g3]))) ?? '') && (await count()) === nBefore)

section('Refusals (nothing is written, the series stays open)')
const refuse = async (label, games) => {
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const n0 = await count()
  const msg = await fails(() => record(s, games(s)))
  check(label, /INVALID_/.test(msg ?? '') && (await count()) === n0 && (await seriesStatus(s)) === 'open', msg)
}
const clone = (g) => JSON.parse(JSON.stringify(g))
await refuse('no game', () => [])
await refuse('8 games', () => Array.from({ length: 8 }, (_, i) => game(Math.min(i + 1, 7), 'blue', 'A', null)))
await refuse('two games with the same number', () => [game(1, 'blue', 'A', null), game(1, 'red', 'B', null)])
await refuse('an unknown key on a game', () => [{ ...game(1, 'blue', 'A', null), groupId: G }])
await refuse('a winner that is neither A nor B', () => [game(1, 'blue', 'C', null)])
await refuse('a side that is not blue or red', () => [game(1, 'green', 'A', null)])
await refuse('game number 0', () => [game(0, 'blue', 'A', null)])
await refuse('lanes that are not a permutation of the picks (one champion swapped for a stranger)', () => { const g = game(1, 'blue', 'A', null); g.lanes.A[2] = 'Stranger'; return [g] })
await refuse('lanes with a duplicate', () => { const g = game(1, 'blue', 'A', null); g.lanes.A[1] = g.lanes.A[0]; return [g] })
await refuse('the lane written on a pick that is not the placement', () => { const g = game(1, 'blue', 'A', null); const p = g.actions.actions.find((a) => a.kind === 'pick'); p.lane = p.lane === 'TOP' ? 'MID' : 'TOP'; return [g] })
await refuse('19 steps', () => { const g = game(1, 'blue', 'A', null); g.actions.actions.pop(); return [g] })
await refuse('a step of the wrong kind (a ban where a pick goes)', () => { const g = game(1, 'blue', 'A', null); g.actions.actions[6].kind = 'ban'; return [g] })
await refuse('a step on the wrong side', () => { const g = game(1, 'blue', 'A', null); g.actions.actions[0].side = 'red'; return [g] })
await refuse('teams that do not match the side we played', () => [game(1, 'blue', 'A', null, { sideA: 'red' })])
await refuse('a champion key that is not a Data Dragon key', () => { const g = game(1, 'blue', 'A', null); g.actions.actions[0].champion = '<script>'; return [g] })
await refuse('a step with an extra key', () => { const g = game(1, 'blue', 'A', null); g.actions.actions[0].puuid = 'x'; return [g] })
await refuse('31 events', () => { const g = game(1, 'blue', 'A', null); g.actions.events = Array.from({ length: 31 }, () => ({ after_step: 3, type: 'undo', team: 'us' })); return [g] })
await refuse('an event of an unknown type', () => { const g = game(1, 'blue', 'A', null); g.actions.events = [{ after_step: 3, type: 'nuke', team: 'us' }]; return [g] })
await refuse('an event after step 20', () => { const g = game(1, 'blue', 'A', null); g.actions.events = [{ after_step: 21, type: 'undo', team: 'us' }]; return [g] })
await refuse('an extra key beside actions and events', () => { const g = game(1, 'blue', 'A', null); g.actions.groupId = G; return [g] })
{
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const n0 = await count()
  const bad = game(2, 'red', 'B', null); bad.lanes.B.pop()
  const msg = await fails(() => record(s, [game(1, 'blue', 'A', null), bad]))
  check('ALL OR NOTHING: a good game followed by a bad one writes neither', /INVALID_/.test(msg ?? '') && (await count()) === n0 && (await seriesStatus(s)) === 'open', msg)
}
{
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const g = game(1, 'blue', 'A', 'odd match', { notes: 'line\u0001one\u0007' + 'x'.repeat(2000), endedAt: '1999-01-01T00:00:00.000Z', patch: 'not a patch' })
  await record(s, [g])
  const r = (await rowsOf(s))[0]
  check('odd text is cleaned, not refused: a match id the journal cannot hold, a date out of range and a bad patch become empty; notes lose control characters and stop at 1000',
    r.match_id === null && r.patch === null && r.notes.length === 1000 && !r.notes.includes(String.fromCharCode(1)) && !r.notes.includes(String.fromCharCode(7)) && new Date(r.played_at) > new Date('2020-01-01'), [r.match_id, r.patch, r.notes.length])
}
{
  const s = await newSeries(TOURN, G, { session: S_TOURN })
  await record(s, [game(1, 'red', 'A', null)])
  check('a tournament event files its games as tournament', (await rowsOf(s))[0].source === 'tournament')
  const s2 = await newSeries(null, G)
  await record(s2, [game(1, 'blue', null, null)])
  check('a series without event files its games as manual, result unknown', (await rowsOf(s2))[0].source === 'manual' && (await rowsOf(s2))[0].win === null)
}
{
  // a game closed before its lanes existed is simply not sent by the worker: here, a game with only 3 picks placed
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const g = game(1, 'blue', 'A', null)
  const dropped = g.actions.actions.find((a) => a.kind === 'pick' && a.team === 'us')
  dropped.champion = null; delete dropped.lane
  g.lanes.A = g.lanes.A.filter((c) => c !== `G1x${dropped.step}`)
  for (const a of g.actions.actions) if (a.kind === 'pick' && a.team === 'us' && a.champion) a.lane = LANES[g.lanes.A.indexOf(a.champion)]
  const msg = await fails(() => record(s, [g]))
  const r = msg === null ? (await rowsOf(s))[0] : null
  check('a missing pick (null) is allowed when the lanes match what was picked, and the row keeps 4 picks',
    msg === null && r.our_picks.length === 4 && r.pick_order.length === 9, msg)
}

section('Cyber L6-1: a match id lifted from another row does not let a player rewrite it')
{
  const OTHER_SERIES = await newSeries(SCRIM, G, { session: S_SCRIM })
  // a row of the group that belongs to an older series, one that dates from days ago, both made by the staff
  await db.query(`insert into public.draft_log (group_id, match_id, source, played_at, side, win, notes, our_picks, series_id, game_number, created_by)
    values ($1, 'EUW1_7001', 'scrim', now() - interval '10 minutes', 'blue', true, 'owned', '[{"champion":"Old","role":"MID"}]', $2, 7, $3)`, [G, SERIES, COACH])
  await db.query(`insert into public.draft_log (group_id, match_id, source, played_at, side, win, notes, our_picks, created_by)
    values ($1, 'EUW1_7002', 'flex', now() - interval '3 days', 'blue', true, 'old row', '[{"champion":"Old","role":"MID"}]', $2)`, [G, COACH])
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const rr2 = await record(s, [game(1, 'blue', 'A', 'EUW1_7001'), game(2, 'blue', 'A', 'EUW1_7002')])
  check('both are written as NEW rows, none is completed', rr2.r.written === 2 && rr2.r.completed === 0, rr2.r)
  const a = await one(`select * from public.draft_log where match_id = 'EUW1_7001'`)
  const b = await one(`select * from public.draft_log where match_id = 'EUW1_7002'`)
  check('the row of another series is untouched (picks, notes, series, no actions)', a.notes === 'owned' && a.series_id === SERIES && a.actions === null && a.our_picks[0].champion === 'Old', a)
  check('the old row is untouched too', b.notes === 'old row' && b.series_id === null && b.actions === null && b.our_picks[0].champion === 'Old', b)
  const mine = await rowsOf(s)
  check('the games are rows of this series, without the match id and noted', mine.length === 2 && mine.every((r) => r.match_id === null && r.notes.includes('match_id non rapproché')), mine.map((r) => r.match_id))
  check('the series is filed (ended)', (await seriesStatus(s)) === 'ended' && !!OTHER_SERIES)
}

section('Cyber L6-3: an impossible date is dropped, not fatal')
{
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const msg = await fails(() => record(s, [game(1, 'blue', 'A', null, { endedAt: '2026-13-45T10:11:12.345Z' })]))
  check('the game is written, dated at the series', msg === null && !!(await rowsOf(s))[0], msg)
}

section('draft_log.actions, the check and the rights')
const okActions = clone(game(1, 'blue', 'A', null).actions)
const asStaffInsert = (actions, side = 'blue') => as(COACH, () => db.query(
  `insert into public.draft_log (group_id, source, played_at, side, actions, created_by) values ($1, 'manual', now(), $2, $3::jsonb, $4)`, [G, side, actions === null ? null : JSON.stringify(actions), COACH]))
check('the staff inserts a game with a valid sequence under the existing policy', (await fails(() => asStaffInsert(okActions))) === null)
check('a sequence made for blue is refused on a red row (the teams would be the wrong way round)', /draft_log_actions_check/.test((await fails(() => asStaffInsert(okActions, 'red'))) ?? ''))
check('a malformed sequence is refused by the table itself', /draft_log_actions_check/.test((await fails(() => asStaffInsert({ actions: [], events: [] }))) ?? ''))
check('no sequence is fine', (await fails(() => asStaffInsert(null))) === null)
check('a member of the group reads the sequence with the rest of the row',
  (await as(PLAYER, () => all('select actions from public.draft_log where actions is not null limit 1'))).length === 1)
check('another group\'s member sees none of it', (await as(OTHER_OWNER, () => all('select 1 from public.draft_log where series_id = $1', [SERIES]))).length === 0)
check('the column UPDATE list did not grow: a staff member cannot rewrite the sequence afterwards',
  /permission denied/i.test((await fails(() => as(COACH, () => db.query(`update public.draft_log set actions = null where series_id = $1`, [SERIES])))) ?? ''))
check('every new definer function pins search_path',
  (await one(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public', 'private') and p.prosecdef and p.proname = 'record_draft_series'
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).n === 0)

if (process.argv[3]) {
  // A payload built by the worker's own code (cloudflare/draft-room/src/record.ts) from a played Bo3, to prove that what the
  // worker sends is what the database accepts. Made by a throw-away vitest run, see docs/notes/DRAFTER_DEPLOIEMENT_LOT6.md.
  section('The worker\'s own payload')
  const payload = JSON.parse(readFileSync(process.argv[3], 'utf-8'))
  await db.query(`insert into public.draft_series (id, team_a_group_id, event_id, session_id, holder_a_user_id, created_by, format, fearless, side_a_game1, team_a_name, team_b_name)
    values ($1, $2, $3, null, $4, $4, 'bo3', 'complet', 'blue', 'Ascend Test', 'Rivals')`, [payload.seriesId, G, SCRIM, COACH])
  const res = await record(payload.seriesId, payload.games)
  const got = await rowsOf(payload.seriesId)
  check('accepted as it is: one row per game, the exact sequence stored, lanes as roles', res.r.written + res.r.completed === payload.games.length && got.length === payload.games.length
    && got.every((r, i) => r.actions.actions.length === 20 && r.our_picks.length === 5 && r.our_picks.every((p, j) => p.role === LANES[j] && p.champion === payload.games[i].lanes.A[j])), res.r)
  check('the undo of game 1 is in its events and the corrected lanes of B are the roles',
    got[0].actions.events.some((e) => e.type === 'undo') && got[0].their_picks[0].champion === payload.games[0].lanes.B[0])
}

section('Cyber L6-2: only the filing links a row to a series')
{
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  const ins = (series, who = COACH) => as(who, () => db.query(
    `insert into public.draft_log (group_id, source, played_at, side, series_id, game_number, created_by) values ($1, 'manual', now(), 'blue', $2, 1, $3)`, [G, series, who]))
  check('a staff member cannot create a row holding the series id of an open series', /SERIES_LINK_FORBIDDEN/.test((await fails(() => ins(s))) ?? ''))
  const plain = await one(`insert into public.draft_log (group_id, source, played_at, side, created_by) values ($1, 'manual', now(), 'blue', $2) returning id`, [G, COACH])
  check('… nor link an existing row to it', /SERIES_LINK_FORBIDDEN|permission denied/i.test((await fails(() => as(COACH, () => db.query('update public.draft_log set series_id = $1 where id = $2', [s, plain.id])))) ?? ''))
  check('the filing is not blocked by it: the series is written', (await fails(() => record(s, [game(1, 'blue', 'A', null)]))) === null && (await rowsOf(s)).length === 1)
  check('deleting a series still unlinks its rows (the foreign key is not a link)', (await fails(() => db.query('delete from public.draft_series where id = $1', [s]))) === null && (await one('select count(*)::int as n from public.draft_log where series_id = $1', [s])).n === 0)
}

section('Filing fills draft_log.roster_count (needs the import migration)')
await db.exec(IMPORT)
await db.exec(ROSTER)
check('the roster migration applies, and twice', (await fails(() => db.exec(ROSTER))) === null)
{
  await db.query(`update public.group_members set puuid = 'puuid-coach-0000000000000', puuid_status = 'verified' where user_id = $1 and group_id = $2`, [COACH, G])
  await db.query(`update public.group_members set puuid = 'puuid-player-000000000000', puuid_status = 'verified' where user_id = $1 and group_id = $2`, [PLAYER, G])
  const mj = (id, puuids) => JSON.stringify({ metadata: { matchId: id }, info: { participants: puuids.map((puuid) => ({ puuid })) } })
  const filed = (m, json) => db.query('insert into public.team_session_games (session_id, match_id, reported_by, match_json) values ($1, $2, $3, $4::jsonb)', [S_SCRIM, m, PLAYER, json])
  await filed('EUW1_8001', mj('EUW1_8001', ['puuid-coach-0000000000000', 'puuid-player-000000000000', 'stranger1', 'stranger2']))
  await filed('EUW1_8002', mj('EUW1_9999', ['puuid-coach-0000000000000', 'puuid-player-000000000000']))
  await db.query(`insert into public.draft_log (group_id, match_id, source, played_at, side, roster_count, created_by) values ($1, 'EUW1_8003', 'flex', now() - interval '10 minutes', 'blue', 4, $2)`, [G, COACH])
  await filed('EUW1_8003', mj('EUW1_8003', ['puuid-coach-0000000000000']))
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  await record(s, [game(1, 'blue', 'A', 'EUW1_8001'), game(2, 'blue', 'A', 'EUW1_8002'), game(3, 'blue', 'A', 'EUW1_8003'), game(4, 'blue', 'A', null)])
  const got = Object.fromEntries((await rowsOf(s)).map((r) => [r.game_number, r.roster_count]))
  check('2 verified members of the roster played game 1', got[1] === 2, got)
  check('a match that is not the row\'s match gives an unknown roster (null)', got[2] === null, got)
  check('the row the sync already counted keeps its own count', got[3] === 4, got)
  check('a game without a match gives an unknown roster', got[4] === null, got)
}
await db.exec(rb('20261212150000_rollback.sql'))
check('rollback of the roster version: the function is gone (the 130200 file restores it)', !(await one(`select to_regprocedure('public.record_draft_series(text,jsonb)') as f`)).f)
await db.exec(RECORD)

section('Cyber L10-1 / L10-2 / R1-R3: a file never decides a real game')
{
  await db.exec(ROSTER) // the filing function that knows import_ref (the roster step above rolled it back)
  const HEX = 'a'.repeat(63)
  const imported = (match, side, win, extra = '', ago = '10 minutes') => db.query(
    `insert into public.draft_log (group_id, match_id, source, played_at, side, win, import_ref, game_number, created_by) values ($1, $2, 'scrim', now() - $7::interval, $3, $4, $5, 1, $6)`,
    [G, match, side, win, HEX + extra, COACH, ago])
  const byMatch = (m) => one('select * from public.draft_log where group_id = $1 and match_id = $2', [G, m])
  check('R1: the 140000 migration applies as a whole and twice (both $$ bodies)', (await fails(() => db.exec(IMPORT))) === null)

  // R2: the same side and the same match id: the filing takes the row over with the result of the room
  await imported('EUW1_7101', 'blue', false, '1')
  await imported('EUW1_7102', 'red', false, '2')
  await imported('EUW1_7104', 'blue', false, '4', '3 hours')
  const s = await newSeries(SCRIM, G, { session: S_SCRIM })
  await record(s, [game(1, 'blue', 'A', 'EUW1_7101'), game(2, 'blue', 'A', 'EUW1_7102'), game(3, 'blue', 'A', 'EUW1_7104')])
  const same = await byMatch('EUW1_7101'), other = await byMatch('EUW1_7102')
  check('R2: the imported row of the same side is released and completed: the room result wins, the mark is gone, it belongs to the series',
    same.import_ref === null && same.win === true && same.series_id === s && same.game_number === 1, same)
  check('R2: its date is the filing\'s, not the file\'s', Math.abs(new Date(same.played_at) - new Date('2026-12-12T10:11:12.345Z')) < 1000, same.played_at)
  const old = await byMatch('EUW1_7104')
  check('R2: a file row far from the series is not taken over either (still imported, not linked)', old.import_ref === HEX + '4' && old.win === false && old.series_id === null, old)
  check('R2: a row of the other side is left alone (still imported, same result, not linked to the series)',
    other.import_ref === HEX + '2' && other.win === false && other.series_id === null, other)

  // L10-2: created_at is the server's
  const before = (await one(`select count(*)::int as n from public.draft_log where import_ref is not null and created_at >= date_trunc('day', now() at time zone 'utc')`)).n
  await db.query(`insert into public.draft_log (group_id, source, played_at, side, import_ref, game_number, created_at, created_by) values ($1, 'manual', now() - interval '1 hour', 'blue', $2, 1, now() - interval '30 days', $3)`, [G, 'b'.repeat(64), COACH])
  const dated = await one(`select created_at > now() - interval '1 minute' as fresh from public.draft_log where import_ref = $1`, ['b'.repeat(64)])
  check('L10-2: a back-dated created_at is replaced by the server time (the daily cap counts it)', dated.fresh === true)
  check('L10-2: the daily count grew by one', (await one(`select count(*)::int as n from public.draft_log where import_ref is not null and created_at >= date_trunc('day', now() at time zone 'utc')`)).n === before + 1)

  // R3: the sync rewrites a file row from the Riot data. actions is bound to the side by the check, so the patch clears it
  await db.query(`insert into public.draft_log (group_id, match_id, source, played_at, side, import_ref, actions, pick_order, game_number, created_by) values ($1, 'EUW1_7103', 'scrim', now() - interval '3 hours', 'blue', $2, $3::jsonb, '["a"]'::jsonb, 2, $4)`,
    [G, 'c'.repeat(64), JSON.stringify(clone(game(1, 'blue', 'A', null).actions)), COACH])
  const withoutClear = await fails(() => db.query(`update public.draft_log set side = 'red', import_ref = null where group_id = $1 and match_id = 'EUW1_7103'`, [G]))
  check('R3: without clearing actions the side change is refused by the check', /draft_log_actions_check/.test(withoutClear ?? ''), withoutClear)
  const patched = await fails(() => db.query(`update public.draft_log set side = 'red', import_ref = null, actions = null, pick_order = null, game_number = null where group_id = $1 and match_id = 'EUW1_7103' and import_ref is not null`, [G]))
  const rewritten = await byMatch('EUW1_7103')
  check('R3: the sync patch (actions, pick_order, game_number cleared) goes through', patched === null && rewritten.side === 'red' && rewritten.import_ref === null && rewritten.actions === null && rewritten.game_number === null, patched ?? rewritten)
}

section('Rollback')
await db.exec(rb('20261212130200_rollback.sql'))
const left = await one(`select to_regprocedure('public.record_draft_series(text,jsonb)') a, to_regprocedure('private.is_draft_actions(jsonb,text)') b,
  (select count(*)::int from information_schema.columns where table_name = 'draft_log' and column_name = 'actions') c`)
check('function, validator and column are gone', !left.a && !left.b && left.c === 0, left)
check('the journal rows stay (picks, bans, lanes)', (await rowsOf(SERIES)).length === 4 && !(await one(`select to_regprocedure('private.draft_log_series_guard()') as f`)).f)
check('the rollback can run twice', (await fails(() => db.exec(rb('20261212130200_rollback.sql')))) === null)
check('the migration applies again after the rollback', (await fails(() => db.exec(RECORD))) === null)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
