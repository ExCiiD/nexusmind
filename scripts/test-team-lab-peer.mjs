#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261211120000_team_lab_peer_detection.sql (Team Lab: the whole roster):
 * submit_team_lab_peer_game and its refusals (non-member, guest, tryout, a game the target or the sender did not play,
 * not a team game, the target's consent off or detection refused), the deduplication (the player's own line wins, the
 * first teammate copy stays), the player's verdicts (dismiss, tier, whole game) surviving the re-sends, the refusal in
 * the settings deleting the detections, RLS, the leave trigger, and the rollback (original functions restored). On a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-team-lab-peer.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261211120000_team_lab_peer_detection.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261211120000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
// 20261211100000_group_invite_links.sql reads auth.users.email_confirmed_at, which the PGlite stub of auth.users lacks.
await db.exec('alter table auth.users add column if not exists email_confirmed_at timestamptz')
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{4,}/)?.[0] ?? e) : 'OK' }

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// ── Seed (as scripts/test-team-mistake-lab.mjs) ───────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), S1 = u(4), S2 = u(5), S3 = u(6), S4 = u(7), SUB = u(8), TRY = u(9), OUTSIDER = u(10), OWNER2 = u(11)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
const pu = (c) => c.repeat(30)
const P1 = pu('a'), P2 = pu('c'), P3 = pu('d'), P4 = pu('e'), P5 = pu('f'), PT = pu('g'), PO = pu('h'), PG = pu('i'), PZ = pu('z')
for (const id of [OWNER, COACH, S1, S2, S3, S4, SUB, TRY, OUTSIDER, OWNER2]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
const member = (g, user, name, roles, puuid = null) => db.query(
  `insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', $3, $4::text[])`, [g, user, name, roles])
  .then(() => puuid && db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where group_id = $2 and user_id = $3`, [puuid, g, user]))
await member(G, OWNER, 'Owner', ['owner'])
await member(G, COACH, 'Coach', ['coach'])
await member(G, S1, 'Starter1', ['starter'], P1)
await member(G, S2, 'Starter2', ['starter'], P2)
await member(G, S3, 'Starter3', ['starter'], P3)
await member(G, S4, 'Starter4', ['starter'], P4)
await member(G, SUB, 'Sub', ['sub'], P5)
await member(G, TRY, 'Tryout', ['tryout'], PT)
await member(G2, OWNER2, 'Owner2', ['owner'])
await member(G2, OUTSIDER, 'Out', ['starter'], PO)
const GS = (await one(`insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, roles, puuid, puuid_status, created_by)
  values ($1, 'GuestStarter', 'GuestStarter', 'EUW', 'EUW1', array['starter'], $2, 'verified', $3) returning id`, [G, PG, OWNER])).id

const day = 86400000
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString()
let matchN = 0
const newMatch = () => `EUW1_71000000${String(++matchN).padStart(2, '0')}`
const TEAM = [P1, P2, P3, P4, P5]
const game = (match, puuid, allies = TEAM, extra = {}) => ({ matchId: match, puuid, champion: 'Ahri', role: 'MIDDLE', win: true,
  playedAt: iso(day), durationSec: 1800, allies, hasVideo: false, ...extra })
const mistake = (i = 0, extra = {}) => ({ slug: 'late-back', label: `Late back ${i}`, category: 'economy', gameTimeSec: 600 + i, severity: 2,
  tier: 'medium', gold: -300, garbageTime: false, autoDetected: false, hasVideo: true, ...extra })
const mistakes = (n) => Array.from({ length: n }, (_, i) => mistake(i))
const peer = (user, target, g, ms, group = G) => as(user, async () => (await one('select public.submit_team_lab_peer_game($1, $2, $3::jsonb, $4::jsonb) as r',
  [group, target, JSON.stringify(g), JSON.stringify(ms)])).r)
const own = (user, g, ms, group = G) => as(user, async () => (await one('select public.submit_team_lab_game($1, $2::jsonb, $3::jsonb) as r',
  [group, JSON.stringify(g), JSON.stringify(ms)])).r)
const review = (user, match, slug, t, verdict, tier = null) => as(user, async () => (await one('select public.review_team_lab_detection($1, $2, $3, $4, $5, $6) as n',
  [G, match, slug, t, verdict, tier])).n)
const lineOf = (match, user) => one('select submitted_by from public.team_lab_games where group_id = $1 and match_id = $2 and user_id = $3', [G, match, user])
const countOf = async (match, user) => (await one('select count(*)::int as n from public.team_lab_mistakes where group_id = $1 and match_id = $2 and user_id = $3', [G, match, user])).n

// ── Roster ──────────────────────────────────────────────────────────────────────────────────────────────────────────
section('team_lab_roster: detect per player')
const roster = await as(S1, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)
check('members of the roster: detect = true', roster.players.filter((p) => p.userId).every((p) => p.detect === true), JSON.stringify(roster.players.map((p) => [p.name, p.detect])))
check('a guest: detect = false (no account)', roster.players.find((p) => p.key === `guest:${GS}`)?.detect === false)

// ── Sending for a teammate ─────────────────────────────────────────────────────────────────────────────────────────
section('submit_team_lab_peer_game')
const A = newMatch()
const r1 = await peer(S1, S2, game(A, P2), mistakes(3))
check('S1 sends S2\'s detections of a team game: stored', r1?.stored === true, JSON.stringify(r1))
check('the line is S2\'s, sent by S1', (await lineOf(A, S2))?.submitted_by === S1)
const flags = await one('select bool_and(auto_detected) as a, bool_or(has_video) as v from public.team_lab_mistakes where match_id = $1 and user_id = $2', [A, S2])
check('stored as auto-detected, without video (whatever the payload says)', flags.a === true && flags.v === false, JSON.stringify(flags))
check('has_video of the game is false', (await one('select has_video from public.team_lab_games where match_id = $1 and user_id = $2', [A, S2])).has_video === false)

section('abuse: who may send, for whom')
check('a non-member sends: NOT_A_MEMBER', (await code(() => peer(OUTSIDER, S2, game(newMatch(), P2), mistakes(1)))) === 'NOT_A_MEMBER')
check('a tryout sends: NOT_A_ROSTER_PLAYER', (await code(() => peer(TRY, S2, game(newMatch(), P2, [PT, P2, P3, P4, P5]), mistakes(1)))) === 'NOT_A_ROSTER_PLAYER')
check('the coach sends: NOT_A_ROSTER_PLAYER', (await code(() => peer(COACH, S2, game(newMatch(), P2), mistakes(1)))) === 'NOT_A_ROSTER_PLAYER')
check('for a non-member of the group: TARGET_NOT_ALLOWED', (await code(() => peer(S1, OUTSIDER, game(newMatch(), PO, [P1, P2, P3, P4, PO]), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('for a guest (no account: a made-up id): TARGET_NOT_ALLOWED', (await code(() => peer(S1, u(99), game(newMatch(), PG, [P1, P2, P3, P4, PG]), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('for a tryout: TARGET_NOT_ALLOWED', (await code(() => peer(S1, TRY, game(newMatch(), PT, [P1, P2, P3, P4, PT]), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('for the coach: TARGET_NOT_ALLOWED', (await code(() => peer(S1, COACH, game(newMatch(), P2), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('for oneself: SELF', (await code(() => peer(S1, S1, game(newMatch(), P1), mistakes(1)))) === 'SELF')
check('anon cannot send', (await fails(() => asAnon(() => db.query('select public.submit_team_lab_peer_game($1, $2, $3::jsonb, $4::jsonb)', [G, S2, JSON.stringify(game(newMatch(), P2)), '[]'])))) !== null)

section('abuse: a game that is not shared')
check('the target is not among the five: NOT_TARGET_GAME', (await code(() => peer(S1, S2, game(newMatch(), P2, [P1, PG, P3, P4, P5]), mistakes(1)))) === 'NOT_TARGET_GAME')
check('the puuid is not one of the target\'s: NOT_TARGET_GAME', (await code(() => peer(S1, S2, game(newMatch(), P3), mistakes(1)))) === 'NOT_TARGET_GAME')
check('an unknown puuid for the target: NOT_TARGET_GAME', (await code(() => peer(S1, S2, game(newMatch(), PZ, [PZ, P1, P3, P4, P5]), mistakes(1)))) === 'NOT_TARGET_GAME')
check('the sender did not play it: NOT_MY_GAME', (await code(() => peer(S1, S2, game(newMatch(), P2, [PG, P2, P3, P4, P5]), mistakes(1)))) === 'NOT_MY_GAME')
check('4 roster players + a stranger: NOT_A_TEAM_GAME', (await code(() => peer(S1, S2, game(newMatch(), P2, [P1, P2, P3, P4, PZ]), mistakes(1)))) === 'NOT_A_TEAM_GAME')
check('in another group where the sender is not: NOT_A_MEMBER', (await code(() => peer(S1, S2, game(newMatch(), P2), mistakes(1), G2))) === 'NOT_A_MEMBER')
check('played 121 days ago: BAD_GAME', (await code(() => peer(S1, S2, game(newMatch(), P2, TEAM, { playedAt: iso(121 * day) }), mistakes(1)))) === 'BAD_GAME')
check('201 mistakes: BAD_MISTAKES', (await code(() => peer(S1, S2, game(newMatch(), P2), mistakes(201)))) === 'BAD_MISTAKES')
// TL1: the sender's category is ignored (the server's table gives it), so a made-up one changes nothing.
const FT = newMatch()
check('a made-up category: ignored, the table\'s is stored', (await code(() => peer(S1, S2, game(FT, P2), [mistake(0, { category: 'note' })]))) === 'OK'
  && (await one('select tag_category from public.team_lab_mistakes where match_id = $1 and user_id = $2', [FT, S2])).tag_category === 'economy')

section('abuse: consent')
await db.query('insert into public.group_sharing (group_id, user_id, share_reviews) values ($1, $2, false)', [G, S3])
check('the target does not share reviews: TARGET_NOT_ALLOWED', (await code(() => peer(S1, S3, game(newMatch(), P3), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('the sender does not share reviews: NO_CONSENT', (await code(() => peer(S3, S2, game(newMatch(), P2), mistakes(1)))) === 'NO_CONSENT')
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S3])

section('deduplication')
check('another teammate sends the same game for S2: kept the first copy (COVERED)', (await peer(S3, S2, game(A, P2), mistakes(5)))?.reason === 'COVERED'
  && (await lineOf(A, S2))?.submitted_by === S1 && (await countOf(A, S2)) === 3)
check('the first sender re-sends: replaced', (await peer(S1, S2, game(A, P2), mistakes(2)))?.stored === true && (await countOf(A, S2)) === 2)
const B = newMatch()
await peer(S1, S2, game(B, P2), mistakes(4))
const ownB = await own(S2, game(B, P2), mistakes(1))
check('the player\'s own send replaces the teammate\'s copy', ownB?.stored === true && (await lineOf(B, S2))?.submitted_by === null && (await countOf(B, S2)) === 1)
check('a teammate cannot write over the player\'s own line (OWN_COPY)', (await peer(S1, S2, game(B, P2), mistakes(4)))?.reason === 'OWN_COPY' && (await countOf(B, S2)) === 1)
const C = newMatch()
await own(S4, game(C, P4), mistakes(2))
check('own line first, teammate after: OWN_COPY', (await peer(S1, S4, game(C, P4), mistakes(6)))?.reason === 'OWN_COPY' && (await countOf(C, S4)) === 2)

section('the player\'s verdicts')
const D = newMatch()
await peer(S1, S2, game(D, P2), mistakes(3))
check('S2 dismisses one detected mistake', (await review(S2, D, 'late-back', 601, 'dismissed')) === 1 && (await countOf(D, S2)) === 2)
check('S2 corrects another one\'s tier', (await review(S2, D, 'late-back', 602, 'tier', 'trivial')) === 1
  && (await one('select tier from public.team_lab_mistakes where match_id = $1 and user_id = $2 and game_time_sec = 602', [D, S2])).tier === 'trivial')
await peer(S1, S2, game(D, P2), mistakes(3))
check('after a re-send: the dismissed line stays out, the corrected tier stays', (await countOf(D, S2)) === 2
  && (await one('select tier from public.team_lab_mistakes where match_id = $1 and user_id = $2 and game_time_sec = 602', [D, S2])).tier === 'trivial'
  && (await one('select count(*)::int as n from public.team_lab_mistakes where match_id = $1 and user_id = $2 and game_time_sec = 601', [D, S2])).n === 0)
check('a teammate cannot review S2\'s detections: NOT_A_DETECTION', (await code(() => review(S3, D, 'late-back', 600, 'dismissed'))) === 'NOT_A_DETECTION')
check('S2 cannot use it on their own line (not a detection): NOT_A_DETECTION', (await code(() => review(S2, B, 'late-back', 600, 'dismissed'))) === 'NOT_A_DETECTION')
check('a bad tier: BAD_VERDICT', (await code(() => review(S2, D, 'late-back', 600, 'tier', 'deadly'))) === 'BAD_VERDICT')
check('a mistake that is not there: NO_SUCH_MISTAKE', (await code(() => review(S2, D, 'late-back', 4000, 'dismissed'))) === 'NO_SUCH_MISTAKE')
check('S2 dismisses the whole game: gone', (await review(S2, D, null, null, 'dismissed')) === 1 && !(await lineOf(D, S2)))
check('a re-send of a dismissed game is refused (DISMISSED)', (await peer(S1, S2, game(D, P2), mistakes(3)))?.reason === 'DISMISSED' && !(await lineOf(D, S2)))
check('the verdicts are S2\'s alone to read', (await as(S1, () => db.query('select 1 from public.team_lab_peer_verdicts'))).rows.length === 0
  && (await as(S2, () => db.query('select 1 from public.team_lab_peer_verdicts'))).rows.length === 3)

section('TL1: no free text in a teammate\'s name')
check('an unknown slug (not a detector\'s): BAD_MISTAKES', (await code(() => peer(S1, S2, game(newMatch(), P2), [mistake(0, { slug: 'late-ward' })]))) === 'BAD_MISTAKES')
check('a manual tag\'s slug (not detected automatically): BAD_MISTAKES', (await code(() => peer(S1, S2, game(newMatch(), P2), [mistake(0, { slug: 'bad-rune-choice' })]))) === 'BAD_MISTAKES')
const T1 = newMatch()
await peer(S1, S2, game(T1, P2), [mistake(0, { label: 'Il joue comme un pied', category: 'draft' }), mistake(1, { slug: 'caught-out', label: 'xxx', category: 'micro' })])
const stored = (await db.query('select tag_slug, tag_label, tag_category from public.team_lab_mistakes where match_id = $1 and user_id = $2 order by ord', [T1, S2])).rows
check('the label and category come from the server\'s table, not the sender', JSON.stringify(stored) === JSON.stringify([
  { tag_slug: 'late-back', tag_label: 'Late back', tag_category: 'economy' }, { tag_slug: 'caught-out', tag_label: 'Caught out alone', tag_category: 'macro' }]), JSON.stringify(stored))
check('the player\'s own send keeps any slug and its label (unchanged)', (await code(() => own(S3, game(newMatch(), P3), [mistake(0, { slug: 'bad-rune-choice', label: 'My own words' })]))) === 'OK')
check('the sender cannot read the reference table', (await fails(() => as(S1, () => db.query('select 1 from private.team_lab_detector_tags')))) !== null)

section('TL2: the send and the refusal take the same lock on the target')
const def = async (sig) => (await one(`select pg_get_functiondef('${sig}'::regprocedure) as d`)).d
check('submit_team_lab_peer_game locks the target before checking it', /team_lab_peer_lock\(p_target\)[\s\S]*team_lab_peer_target_ok/.test(await def('public.submit_team_lab_peer_game(uuid, uuid, jsonb, jsonb)')))
check('set_team_lab_peer_detection locks the caller before deleting', /team_lab_peer_lock\(v_uid\)[\s\S]*delete from public\.team_lab_games/.test(await def('public.set_team_lab_peer_detection(boolean)')))
check('the lock is a transaction-level advisory lock', /pg_advisory_xact_lock/.test(await def('private.team_lab_peer_lock(uuid)')))
const heldDuring = async (sql, params, user) => {
  await db.exec('begin')
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user])
    await db.exec('set local role authenticated')
    await db.query(sql, params)
    await db.exec('reset role')
    const key = (await one(`select hashtextextended('team_lab_peer:' || $1::text, 0) as k`, [sql.includes('peer_detection') ? user : S2])).k
    const n = (await one(`select count(*)::int as n from pg_locks where locktype = 'advisory' and granted
      and ((classid::bigint << 32) | objid::bigint) = ($1::bigint & x'ffffffffffffffff'::bigint)`, [key])).n
    return n
  } finally { await db.exec('commit').catch(() => db.exec('rollback')) }
}
check('a send holds the target\'s lock until it commits', (await heldDuring('select public.submit_team_lab_peer_game($1, $2, $3::jsonb, $4::jsonb)', [G, S2, JSON.stringify(game(newMatch(), P2)), JSON.stringify(mistakes(1))], S1)) === 1)
check('a refusal holds the same lock until it commits', (await heldDuring('select public.set_team_lab_peer_detection(true)', [], S2)) === 1)
check('no lock is left after the commit', (await one(`select count(*)::int as n from pg_locks where locktype = 'advisory'`)).n === 0)

section('TL4: at most 300 teammate sends per sender per hour')
await db.query(`update private.team_lab_peer_rate set n = 300, window_start = now() where user_id = $1`, [S1])
check('the 301st send in the hour: RATE_LIMITED', (await code(() => peer(S1, S2, game(newMatch(), P2), mistakes(1)))) === 'RATE_LIMITED')
check('another sender is not limited', (await code(() => peer(S3, S2, game(newMatch(), P2), mistakes(1)))) === 'OK')
await db.query(`update private.team_lab_peer_rate set window_start = now() - interval '61 minutes' where user_id = $1`, [S1])
check('an hour later: accepted, and the count starts again', (await code(() => peer(S1, S2, game(newMatch(), P2), mistakes(1)))) === 'OK'
  && (await one('select n from private.team_lab_peer_rate where user_id = $1', [S1])).n === 1)
check('the player\'s own sends are not counted', (await code(() => own(S1, game(newMatch(), P1), mistakes(1)))) === 'OK'
  && (await one('select n from private.team_lab_peer_rate where user_id = $1', [S1])).n === 1)
check('the sender cannot reset their counter', (await fails(() => as(S1, () => db.query('delete from private.team_lab_peer_rate')))) !== null)

section('RLS')
const reads = async (user, match, author) => (await as(user, () => db.query('select 1 from public.team_lab_games where group_id = $1 and match_id = $2 and user_id = $3', [G, match, author]))).rows.length === 1
check('the coach reads a detection made for S2', await reads(COACH, A, S2))
check('another starter reads it', await reads(S4, A, S2))
check('a tryout does not', !(await reads(TRY, A, S2)))
check('a member of another group does not', !(await reads(OUTSIDER, A, S2)))
for (const [label, sql] of Object.entries({
  'write a verdict directly': `insert into public.team_lab_peer_verdicts (group_id, match_id, user_id, tag_slug, game_time_sec, verdict) values ('${G}', '${A}', '${S2}', 'x', 1, 'dismissed')`,
  'write a refusal directly': `insert into public.team_lab_peer_optout (user_id) values ('${S2}')`,
  'set submitted_by directly': `update public.team_lab_games set submitted_by = null where user_id = '${S2}'`,
})) check(`authenticated cannot ${label}`, (await fails(() => as(S2, () => db.query(sql)))) !== null)

section('refusing the detection (Paramètres)')
const E = newMatch()
await peer(S3, S2, game(E, P2), mistakes(2))
const before = (await one('select count(*)::int as n from public.team_lab_games where user_id = $1 and submitted_by is not null', [S2])).n
const off = await as(S2, async () => (await one('select public.set_team_lab_peer_detection(false) as a')).a)
check(`S2 refuses: every detection made for them goes (${before} games)`, off === false && before >= 2
  && (await one('select count(*)::int as n from public.team_lab_games where user_id = $1 and submitted_by is not null', [S2])).n === 0)
check('S2\'s own lines stay', (await lineOf(B, S2))?.submitted_by === null)
check('S2\'s verdicts go too', (await one('select count(*)::int as n from public.team_lab_peer_verdicts where user_id = $1', [S2])).n === 0)
check('a send after the refusal: TARGET_NOT_ALLOWED (TL4: one code)', (await code(() => peer(S1, S2, game(newMatch(), P2), mistakes(1)))) === 'TARGET_NOT_ALLOWED')
check('the roster says detect = false for S2', (await as(S1, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)).players.find((p) => p.userId === S2)?.detect === false)
check('S2 reads their refusal; S1 does not', (await as(S2, () => db.query('select 1 from public.team_lab_peer_optout'))).rows.length === 1
  && (await as(S1, () => db.query('select 1 from public.team_lab_peer_optout'))).rows.length === 0)
await as(S2, () => db.query('select public.set_team_lab_peer_detection(true)'))
check('S2 allows again: sends accepted', (await peer(S1, S2, game(newMatch(), P2), mistakes(1)))?.stored === true)
check('anon cannot refuse for anyone', (await fails(() => asAnon(() => db.query('select public.set_team_lab_peer_detection(false)')))) !== null)
await db.query('update public.group_sharing set share_reviews = false where group_id = $1 and user_id = $2', [G, S3])
await db.query('update public.group_sharing set share_reviews = true where group_id = $1 and user_id = $2', [G, S3])

section('sender quota (15,000)')
const fillSent = async (sender, target, games, prefix) => {
  await db.query(`insert into public.team_lab_games (group_id, match_id, user_id, puuid, champion, win, played_at, duration_sec, allies, roster_keys, submitted_by)
    select $1, $4 || lpad(n::text, 6, '0'), $2::uuid, $3, 'Ahri', true, now() - interval '1 day', 1800, array[$3, $3 || 'x', $3 || 'y', $3 || 'z', $3 || 'w'], array[$2::uuid::text], $5::uuid
    from generate_series(1, $6) n`, [G, target, P4, prefix, sender, games])
  await db.query(`insert into public.team_lab_mistakes (group_id, match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec, severity)
    select $1, $4 || lpad(n::text, 6, '0'), $2, o, 'x', 'x', 'macro', 1, 1 from generate_series(1, $3) n, generate_series(0, 199) o`, [G, target, games, prefix])
}
await fillSent(SUB, S4, 75, 'EUW1_83') // 15,000 sent by SUB about S4
check('15,000 sent by one app: SENDER_FULL', (await code(() => peer(SUB, S1, game(newMatch(), P1), mistakes(1)))) === 'SENDER_FULL')
await db.query("delete from public.team_lab_games where match_id like 'EUW1_83%'")
check('room again', (await peer(SUB, S1, game(newMatch(), P1), mistakes(1)))?.stored === true)

section('leaving the group')
const F = newMatch(), H = newMatch()
await peer(S4, S1, game(F, P1), mistakes(1))
await peer(S1, S2, game(H, P2), mistakes(1)) // S2's refusal above deleted A (as it must): a fresh detection
check('S4 sent a detection for S1', (await lineOf(F, S1))?.submitted_by === S4)
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, S4])
check('S4 leaves: the detections they sent go', !(await lineOf(F, S1)))
check('the others\' detections stay', (await lineOf(H, S2))?.submitted_by === S1)
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, S2])
check('S2 leaves: the detections made for them go', !(await lineOf(H, S2)))

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback passes', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
const left = await one(`select (select count(*)::int from pg_proc where proname in ('submit_team_lab_peer_game', 'review_team_lab_detection', 'set_team_lab_peer_detection', 'team_lab_peer_target_ok', 'team_lab_forget_peer_on_leave', 'team_lab_peer_lock')) as f,
  to_regclass('private.team_lab_detector_tags') as dt, to_regclass('private.team_lab_peer_rate') as pr,
  to_regclass('public.team_lab_peer_verdicts') as v, to_regclass('public.team_lab_peer_optout') as o,
  (select count(*)::int from information_schema.columns where table_name = 'team_lab_games' and column_name = 'submitted_by') as c,
  (select count(*)::int from pg_trigger where tgname = 'team_lab_peer_member_left') as t`)
check('nothing of the peer detection is left', left.f === 0 && left.dt === null && left.pr === null && left.v === null && left.o === null && left.c === 0 && left.t === 0, JSON.stringify(left))
const r2 = await as(S1, async () => (await one('select public.team_lab_roster($1) as r', [G])).r)
check('team_lab_roster is the original (no detect)', r2.players.every((p) => !('detect' in p)))
check('submit_team_lab_game is the original (no submitted_by)', !(await one(`select pg_get_functiondef('public.submit_team_lab_game(uuid, jsonb, jsonb)'::regprocedure) as d`)).d.includes('submitted_by'))
await member(G, S2, 'Starter2', ['starter'], P2) // S2 left above: back, for a team game of five
check('the player\'s own send still works', (await code(() => own(S1, game(newMatch(), P1, [P1, P2, P3, P5, PG]), mistakes(1)))) === 'OK')
err = await fails(() => db.exec(migration))
check('the migration re-applies after its rollback', err === null, err)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
