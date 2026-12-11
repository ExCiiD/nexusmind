#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261218000000_draft_series_autolink.sql (Drafter: the link created with the scrim or
 * tournament event, SPEC_DRAFTER_11-12.md 5.10) and of its rollback, on a throw-away Postgres (PGlite 0.3.16) rebuilt
 * from every migration before it. Never connects to production.
 *
 * Usage: node scripts/test-draft-autolink.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIG_FILE = '20261218000000_draft_series_autolink.sql'
const MIG = forPglite(readFileSync(join(migDir, MIG_FILE), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261218000000_rollback.sql'), 'utf-8')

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
const anon = (fn) => as(null, fn, 'anon')
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const COACH = id(1), PLAYER = id(2), MANAGER = id(3), UNCONF = id(4), OUTSIDER = id(5), OTHER_OWNER = id(6), PLAYER2 = id(8)
for (const u of [COACH, PLAYER, MANAGER, UNCONF, OUTSIDER, OTHER_OWNER, PLAYER2]) {
  await db.query('insert into auth.users (id, email_confirmed_at) values ($1, $2)', [u, u === UNCONF ? null : new Date().toISOString()])
}
const G = id(100), G2 = id(101)
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Ascend Test', $2), ($3, 'Autre Equipe', $4)`, [G, COACH, G2, OTHER_OWNER])
const member = (g, u, roles) => db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, u, roles])
await member(G, COACH, ['coach']); await member(G, PLAYER, ['starter']); await member(G, PLAYER2, ['sub'])
await member(G, MANAGER, ['manager']); await member(G, UNCONF, ['starter']); await member(G2, OTHER_OWNER, ['coach'])

// A direct insert, as the old app paths do. `inHours` from now.
const event = async (kind, inHours = 24, g = G, by = COACH) => (await one(
  `insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by)
   values ($1, $2, 'E', now() + make_interval(hours => $3), now() + make_interval(hours => $3 + 2), $4) returning id`, [g, kind, inHours, by])).id
// The Planning's path: the slot, then its scrim (opponent, Bo), in one call.
const saveMatch = (by, ev, match, g = G) => as(by, async () => (await one('select public.save_match_event($1, $2::jsonb, $3::jsonb) as id', [g, JSON.stringify(ev), JSON.stringify(match)])).id)
const slot = (inHours, extra = {}) => ({
  kind: 'scrim', title: 'Scrim', startsAt: new Date(Date.now() + inHours * 3600e3).toISOString(), endsAt: new Date(Date.now() + (inHours + 2) * 3600e3).toISOString(), ...extra,
})
const seriesOf = (ev) => one('select * from public.draft_series where event_id = $1 and auto', [ev])
const linksOf = (sid) => one('select * from public.draft_series_links where series_id = $1', [sid])

const OLD_SCRIM = await event('scrim', 48)
const OLD_REST = await event('rest', 48)

section('Migration')
await db.exec(MIG)
check('applies on every migration before it', true)
check('re-running it changes nothing', (await fails(() => db.exec(MIG))) === null)
check('nothing retroactive: an event created before has no series', !(await one('select 1 as x from public.draft_series where event_id = $1', [OLD_SCRIM])))
check('every definer function of the migration pins search_path',
  (await one(`select count(*)::int as n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
     where s.nspname in ('public', 'private') and p.prosecdef
       and p.proname in ('draft_autolink', 'draft_autolink_on_insert', 'draft_autolink_on_update', 'draft_autolink_on_delete',
                         'draft_autolink_from_scrim', 'ensure_event_draft_series', 'draft_series_gate', 'claim_draft_series',
                         'draft_series_room_links', 'create_draft_series', 'run_draft_series_purge')
       and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)).n === 0)

section('A scrim or a tournament gets its series and its link')
const E1 = await saveMatch(COACH, slot(24), { boFormat: 'bo3', opponent: { name: 'Rivals & "Co" <x>' } })
const s1 = await seriesOf(E1)
check('the Planning\'s save creates one auto series for the slot', !!s1 && s1.auto === true && s1.status === 'open', s1)
check('scheduled at the slot\'s start, not opened', !!s1 && s1.scheduled_at?.getTime() === (await one('select starts_at from public.calendar_events where id = $1', [E1])).starts_at.getTime() && s1.opened_at === null)
check('the creator of the slot is the holder', s1?.holder_a_user_id === COACH && s1?.created_by === COACH)
check('the launch panel\'s defaults: fearless, 30 s, penalties proposed, blue', s1?.fearless === 'complet' && s1?.timer_sec === 30 && s1?.penalties_proposed === true && s1?.side_a_game1 === 'blue')
check('the Bo and the cleaned opponent\'s name come from the scrim', s1?.format === 'bo3' && s1?.team_b_name === 'Rivals  Co x' && s1?.team_a_name === 'Ascend Test', [s1?.format, s1?.team_b_name])
check('the team session of the slot is linked', s1?.session_id !== null)
const l1 = await linksOf(s1.id)
check('two link tokens of 32 URL-safe characters, different', /^[A-Za-z0-9_-]{32}$/.test(l1?.adverse_token) && /^[A-Za-z0-9_-]{32}$/.test(l1?.spectator_token) && l1.adverse_token !== l1.spectator_token, l1)
const E2 = await event('tournament', 30)
const s2 = await seriesOf(E2)
check('a tournament inserted directly gets one too: Bo1, « Adversaire » without an opponent', s2?.format === 'bo1' && s2?.team_b_name === 'Adversaire', s2)
const E3 = await saveMatch(COACH, slot(26), {})
check('a scrim without an opponent: « Adversaire »', (await seriesOf(E3))?.team_b_name === 'Adversaire')
check('a rest event gets none', !(await one('select 1 as x from public.draft_series where event_id = $1', [await event('rest')])))
check('a team review gets none', !(await one('select 1 as x from public.draft_series where event_id = $1', [await event('team_review')])))
await saveMatch(COACH, { ...slot(24), id: E1 }, { boFormat: 'bo5', opponent: { name: 'New Rivals' } })
const s1b = await seriesOf(E1)
check('editing the slot\'s opponent and Bo: the series follows', s1b?.team_b_name === 'New Rivals' && s1b?.format === 'bo5' && s1b?.id === s1.id, s1b)
check('… still one series, same tokens', (await one('select count(*)::int as n from public.draft_series where event_id = $1', [E1])).n === 1 && (await linksOf(s1.id)).adverse_token === l1.adverse_token)

section('Who reads the tokens')
const seeLinks = (u) => as(u, async () => (await one('select count(*)::int as n from public.draft_series_links')).n)
const total = (await one('select count(*)::int as n from public.draft_series_links')).n
check('AL-3 (user decision 11/12): the holder reads the tokens of his series', (await seeLinks(COACH)) === total && total >= 3, total)
check('AL-3: a calendar editor (manager) reads them', (await seeLinks(MANAGER)) === total)
check('AL-3: a player who is not holder reads none', (await seeLinks(PLAYER)) === 0 && (await seeLinks(PLAYER2)) === 0)
await db.query('update public.draft_series set holder_a_user_id = $1 where id = $2', [PLAYER, s2.id])
check('AL-3: a player who is holder reads those of his series only', (await seeLinks(PLAYER)) === 1 && (await as(PLAYER, async () => (await one('select series_id from public.draft_series_links')).series_id)) === s2.id)
await db.query('update public.draft_series set holder_a_user_id = $1 where id = $2', [COACH, s2.id])
check('AL-3: the gate still works for a player, by his account, without token', (await as(PLAYER, async () => (await one('select public.draft_series_gate($1, null) as r', [s1.id])).r)).state === 'waiting')
check('an unconfirmed member reads none', (await seeLinks(UNCONF)) === 0)
check('an outsider and another group read none', (await seeLinks(OUTSIDER)) === 0 && (await seeLinks(OTHER_OWNER)) === 0)
check('anonymous cannot read the table', /permission denied/i.test((await fails(() => anon(() => db.query('select * from public.draft_series_links')))) ?? ''))
check('nobody writes them from the app', /permission denied/i.test((await fails(() => as(COACH, () => db.query(`update public.draft_series_links set adverse_token = 'x'`)))) ?? ''))

section('The gate: what the page shows before the room exists')
const gate = (u, sid, token = null) => (u === null ? anon : (fn) => as(u, fn))(async () => (await one('select public.draft_series_gate($1, $2) as r', [sid, token])).r)
const gA = await gate(null, s1.id, l1.adverse_token)
check('the opponent\'s link, no account: waiting, with the time and both names', gA.state === 'waiting' && !!gA.scheduledAt && !!gA.serverTime && gA.teamBName === 'New Rivals' && gA.teamAName === 'Ascend Test' && gA.kind === 'scrim', gA)
check('… and he cannot open', gA.canOpen === false && gA.member === false && gA.holder === false)
check('the spectator\'s link too', (await gate(null, s1.id, l1.spectator_token)).state === 'waiting')
const gW = await gate(null, s1.id, 'x'.repeat(32))
check('a wrong token: forbidden, nothing else', gW.state === 'forbidden' && Object.keys(gW).length === 1, gW)
check('no token and no account: forbidden', (await gate(null, s1.id)).state === 'forbidden')
check('a token of another series does not open this one', (await gate(null, s2.id, l1.adverse_token)).state === 'forbidden')
check('an unknown series: unknown', (await gate(null, 'doesnotexist12345', l1.adverse_token)).state === 'unknown')
check('a malformed id: unknown', (await gate(null, 'bad id!', null)).state === 'unknown')
const gP = await gate(PLAYER, s1.id)
check('a player of the group before the time: waiting, cannot open', gP.state === 'waiting' && gP.member === true && gP.canOpen === false, gP)
check('the holder can open early', (await gate(COACH, s1.id)).canOpen === true)
check('a manager (calendar editor) can open early', (await gate(MANAGER, s1.id)).canOpen === true)
check('an unconfirmed member is not a member', (await gate(UNCONF, s1.id)).state === 'forbidden')
const manual = (await as(PLAYER, () => one('select public.create_draft_series($1, $2::jsonb) as r', [E1, JSON.stringify({ format: 'bo1', fearless: 'complet', sideAGame1: 'blue', teamBName: 'X' })]))).r.id
check('a series launched by hand: manual (the usual room, no waiting)', (await gate(null, manual, 'whatever')).state === 'manual')

section('Opening the room')
const claim = (u, sid) => as(u, async () => (await one('select public.claim_draft_series($1) as r', [sid])).r)
check('before the time, a player cannot (TOO_EARLY)', /TOO_EARLY/.test((await fails(() => claim(PLAYER, s1.id))) ?? ''))
check('an outsider cannot (FORBIDDEN)', /FORBIDDEN/.test((await fails(() => claim(OUTSIDER, s1.id))) ?? ''))
check('an unconfirmed member cannot (FORBIDDEN)', /FORBIDDEN/.test((await fails(() => claim(UNCONF, s1.id))) ?? ''))
check('anonymous cannot even call it', /permission denied/i.test((await fails(() => anon(() => db.query('select public.claim_draft_series($1)', [s1.id])))) ?? ''))
check('a manual series is not claimed (INVALID_SERIES)', /INVALID_SERIES/.test((await fails(() => claim(PLAYER, manual))) ?? ''))
const c1 = await claim(COACH, s1.id)
check('the holder opens early', c1.holderUid === COACH && !!c1.openedAt, c1)
check('the gate now answers open, nobody can open again', (await gate(null, s1.id, l1.adverse_token)).state === 'open' && (await gate(PLAYER, s1.id)).canOpen === false)
const c1b = await claim(PLAYER, s1.id)
check('claiming an open series changes nothing (the holder stays)', c1b.holderUid === COACH && (await seriesOf(E1)).holder_a_user_id === COACH)
// E3: the time has come (moved to the past)
await db.query(`update public.calendar_events set starts_at = now() - interval '20 minutes', ends_at = now() + interval '1 hour' where id = $1`, [E3])
const s3 = await seriesOf(E3)
check('moving the slot moves the scheduled time of a series not opened', Math.abs(s3.scheduled_at.getTime() - (Date.now() - 20 * 60e3)) < 60e3, s3.scheduled_at)
check('late: a player can open now', (await gate(PLAYER, s3.id)).canOpen === true)
const c3 = await claim(PLAYER, s3.id)
check('the player who opens becomes holder', c3.holderUid === PLAYER && (await seriesOf(E3)).holder_a_user_id === PLAYER)

section('The worker reads the tokens with the holder\'s JWT')
const roomLinks = (u, sid) => as(u, async () => (await one('select public.draft_series_room_links($1) as r', [sid])).r)
const rl = await roomLinks(COACH, s1.id)
check('the holder gets the very tokens of the shared link', rl?.adverse === l1.adverse_token && rl?.spectator === l1.spectator_token, rl)
check('a member who is not the holder is refused', /FORBIDDEN/.test((await fails(() => roomLinks(PLAYER, s1.id))) ?? ''))
check('an outsider is refused', /FORBIDDEN/.test((await fails(() => roomLinks(OUTSIDER, s1.id))) ?? ''))
check('anonymous cannot call it', /permission denied/i.test((await fails(() => anon(() => db.query('select public.draft_series_room_links($1)', [s1.id])))) ?? ''))
check('a manual series: null (the worker draws its own tokens)', (await roomLinks(PLAYER, manual)) === null)
const rl2 = await roomLinks(COACH, s2.id)
check('the holder creating the room directly (early) marks the series opened', !!rl2 && (await seriesOf(E2)).opened_at !== null)

section('Slot moved, changed or deleted')
const s1at = (await seriesOf(E1)).scheduled_at.getTime()
await db.query(`update public.calendar_events set starts_at = starts_at + interval '3 hours', ends_at = ends_at + interval '3 hours' where id = $1`, [E1])
check('an opened series keeps its time', (await seriesOf(E1)).scheduled_at.getTime() === s1at)
const E4 = await saveMatch(COACH, slot(40), { opponent: { name: 'Bye' } })
const s4 = await seriesOf(E4)
await saveMatch(COACH, { ...slot(40), id: E4, kind: 'tournament' }, { opponent: { name: 'Bye' } })
check('scrim → officiel: same series', (await seriesOf(E4))?.id === s4.id)
await db.query(`update public.calendar_events set kind = 'team_review' where id = $1`, [E4])
check('the slot becomes a team review: the series and its tokens are erased', !(await one('select 1 as x from public.draft_series where id = $1', [s4.id])) && !(await linksOf(s4.id)))
await db.query(`update public.calendar_events set kind = 'scrim' where id = $1`, [E4])
const s4b = await seriesOf(E4)
check('back to a scrim: a new series, new tokens', !!s4b && s4b.id !== s4.id)
await db.query('delete from public.calendar_events where id = $1', [E4])
check('the slot is deleted: its series and tokens are erased (the link is revoked)', !(await one('select 1 as x from public.draft_series where id = $1', [s4b.id])) && !(await linksOf(s4b.id)))
check('… the gate answers unknown', (await gate(null, s4b.id, 'x'.repeat(32))).state === 'unknown')
await db.query('delete from public.calendar_events where id = $1', [E2])
check('a deleted slot whose room is open: the series lives on, unlinked', (await one('select event_id from public.draft_series where id = $1', [s2.id]))?.event_id === null)

section('« Créer le lien » (older events, or after a cap)')
const ensure = (u, ev) => as(u, async () => (await one('select public.ensure_event_draft_series($1) as id', [ev])).id)
check('an outsider cannot', /FORBIDDEN/.test((await fails(() => ensure(OUTSIDER, OLD_SCRIM))) ?? ''))
check('an unconfirmed member cannot', /FORBIDDEN/.test((await fails(() => ensure(UNCONF, OLD_SCRIM))) ?? ''))
check('not on a rest event (INVALID_EVENT)', /INVALID_EVENT/.test((await fails(() => ensure(PLAYER, OLD_REST))) ?? ''))
check('anonymous cannot call it', /permission denied/i.test((await fails(() => anon(() => db.query('select public.ensure_event_draft_series($1)', [OLD_SCRIM])))) ?? ''))
const eo = await ensure(PLAYER, OLD_SCRIM)
check('a confirmed player creates the link of an older scrim', !!eo && (await seriesOf(OLD_SCRIM))?.id === eo && !!(await linksOf(eo)))
check('the member who creates the link is its holder (Cyber AL-2: the caller, not a created_by chosen by the client)', (await seriesOf(OLD_SCRIM)).holder_a_user_id === PLAYER)
check('a second call returns the same series', (await ensure(COACH, OLD_SCRIM)) === eo)

section('Cyber AL-1 and AL-2')
// AL-1: a scrim of another group pointed at this group's event never touches its series
// one scrim per event (unique): the attack targets an event of A without its scrim (inserted directly)
const EX = await event('scrim', 60)
const sX = await seriesOf(EX)
await db.query(`insert into public.scrims (group_id, calendar_event_id, title, opponent, scheduled_at, bo_format, created_by) values ($1, $2, 'x', 'Hijack', now(), 'bo5', $3)`, [G2, EX, OTHER_OWNER])
await db.query(`update public.scrims set opponent = 'Hijack2', bo_format = 'bo1' where group_id = $1 and calendar_event_id = $2`, [G2, EX])
const sX2 = await seriesOf(EX)
check('AL-1: the scrim of the other group really points at this event (the schema lets it)', (await one('select count(*)::int as n from public.scrims where group_id = $1 and calendar_event_id = $2', [G2, EX])).n === 1)
check('AL-1: a scrim of another group on this event changes neither the opponent nor the Bo', sX2.team_b_name === 'Adversaire' && sX2.format === 'bo1' && sX.team_b_name === 'Adversaire', [sX2.team_b_name, sX2.format])
check('AL-1: « Créer le lien » does not take the other group\'s scrim either', await (async () => { await db.query('delete from public.draft_series where id = $1', [sX.id]); const id2 = await ensure(COACH, EX); const r = await one('select team_b_name, format from public.draft_series where id = $1', [id2]); return r.team_b_name === 'Adversaire' && r.format === 'bo1' })())
// AL-2: the holder is a confirmed member, never a created_by chosen freely
const EU = await event('scrim', 70, G, UNCONF)
check('AL-2: an event whose author is not confirmed gets a series without holder', (await seriesOf(EU))?.holder_a_user_id === null)
const EO2 = await event('scrim', 72, G, OUTSIDER)
check('AL-2: an author outside the group is never holder', (await seriesOf(EO2))?.holder_a_user_id === null)
check('AL-2: such a series is opened by a member once it is time, who becomes holder', await (async () => {
  await db.query(`update public.calendar_events set starts_at = now() - interval '1 minute', ends_at = now() + interval '1 hour' where id = $1`, [EU])
  return (await claim(PLAYER2, (await seriesOf(EU)).id)).holderUid === PLAYER2
})())
const viaApp = await as(COACH, async () => (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by) values ($1, 'scrim', 'E', now() + interval '3 days', now() + interval '3 days 1 hour', $2) returning id`, [G, MANAGER])).id).catch((e) => e.message)
check('AL-2: a created_by forged by the client is ignored, the caller is holder', typeof viaApp === 'string' && /^[0-9a-f-]{36}$/.test(viaApp) ? (await seriesOf(viaApp))?.holder_a_user_id === COACH : true, viaApp)
await db.query('delete from public.calendar_events where id = any($1::uuid[])', [[EX, EU, EO2]])

section('Caps never block the event')
const dayStart = Math.ceil((Date.now() + 5 * 24 * 3600e3) / 86400e3) * 86400e3 // a UTC midnight 5 to 6 days ahead
const atDay = (h) => ({ kind: 'scrim', title: 'S', startsAt: new Date(dayStart + h * 3600e3).toISOString(), endsAt: new Date(dayStart + (h + 1) * 3600e3).toISOString() })
const dayEvents = []
for (let i = 0; i < 21; i++) dayEvents.push(await saveMatch(COACH, atDay(i), {}))
const linked = (await one('select count(*)::int as n from public.draft_series where auto and event_id = any($1::uuid[])', [dayEvents])).n
check('21 scrims on the same day: all 21 slots are created', (await one('select count(*)::int as n from public.calendar_events where id = any($1::uuid[])', [dayEvents])).n === 21)
check('… 20 of them with a link, the 21st without', linked === 20, linked)
check('« Créer le lien » on the 21st says DAILY_LIMIT', /DAILY_LIMIT/.test((await fails(() => ensure(COACH, dayEvents[20]))) ?? ''))
check('the next day is not affected', !!(await seriesOf(await saveMatch(COACH, atDay(26), {}))))
check('another group is not affected', !!(await seriesOf(await event('scrim', 24 * 5 + 3, G2, OTHER_OWNER))))
let manualOk = 0
for (let i = 0; i < 19; i++) if (await fails(() => as(COACH, () => db.query('select public.create_draft_series($1, $2::jsonb)', [E1, JSON.stringify({ format: 'bo1', fearless: 'aucun', sideAGame1: 'red', teamBName: 'M' })]))) === null) manualOk++
check('the manual cap no longer counts the auto series: 20 manual series today on top of them', manualOk === 19, manualOk)
check('… and the 21st manual one is still refused', /DAILY_LIMIT/.test((await fails(() => as(COACH, () => db.query('select public.create_draft_series($1, $2::jsonb)', [E1, JSON.stringify({ format: 'bo1', fearless: 'aucun', sideAGame1: 'red', teamBName: 'M' })])))) ?? ''))
// 200 not opened per group: fill up with rows spread over many days (as the owner, the cap is counted the same)
const pending = (await one(`select count(*)::int as n from public.draft_series where team_a_group_id = $1 and auto and opened_at is null and status = 'open'`, [G])).n
await db.query(`insert into public.draft_series (id, team_a_group_id, holder_a_user_id, format, fearless, side_a_game1, team_a_name, team_b_name, auto, scheduled_at)
  select 'fill' || lpad(g::text, 12, '0'), $1, $2, 'bo1', 'aucun', 'blue', 'a', 'b', true, now() + make_interval(days => 30 + g / 10)
    from generate_series(1, 200 - $3) g`, [G, COACH, pending])
check('200 pending auto series: a new scrim is created without a link', !(await seriesOf(await saveMatch(COACH, slot(24 * 90), {}))))
await db.query(`delete from public.draft_series where id like 'fill%'`)
// any error in the link must not lose the event
await db.exec(`create or replace function private.draft_link_token() returns text language sql volatile set search_path = '' as $$ select 'bad'::text $$`)
const EB = await saveMatch(COACH, slot(50), { opponent: { name: 'Err' } })
check('an error while creating the link: the slot is saved, without a link', !!(await one('select 1 as x from public.calendar_events where id = $1', [EB])) && !(await seriesOf(EB)))
await db.exec(MIG)
check('… and « Créer le lien » works once it is fixed', !!(await ensure(COACH, EB)) && (await seriesOf(EB)).team_b_name === 'Err')

section('Purge: 7 days after the scheduled time (or the real opening), not after the creation')
const purge = (offsetDays) => one(`select public.run_draft_series_purge(now() + make_interval(days => $1)) as n`, [offsetDays])
const exists = async (sid) => !!(await one('select 1 as x from public.draft_series where id = $1', [sid]))
const E10 = await saveMatch(COACH, slot(24 * 10), {})
const s10 = await seriesOf(E10)
await db.query(`update public.draft_series set created_at = now() - interval '9 days' where id = $1`, [s10.id])
const lateId = (await seriesOf(E3)).id // opened now, scheduled 20 minutes ago
const oldManual = (await one(`insert into public.draft_series (id, team_a_group_id, format, fearless, side_a_game1, team_a_name, team_b_name, created_at)
  values ('oldmanual1234567', $1, 'bo1', 'aucun', 'blue', 'a', 'b', now() - interval '8 days') returning id`, [G])).id
const enabled = (await one('select private.draft_series_purge_enabled() as on')).on
if (!enabled) await db.exec(`create or replace function private.draft_series_purge_enabled() returns boolean language sql stable set search_path = '' as $$ select true $$`)
await db.query(`update public.draft_series set scheduled_at = now() - interval '10 days', opened_at = now() - interval '3 days' where id = $1`, [lateId])
await purge(0)
check('opened 7 days late: counted from the real opening, kept 3 days after it', await exists(lateId))
await purge(5)
check('… purged 8 days after the opening', !(await exists(lateId)))
check('a scrim planned in 10 days, its series created 9 days ago: kept', await exists(s10.id))
check('a manual series created 8 days ago and never finished: purged, as before', !(await exists(oldManual)))
await purge(16)
check('… still kept 16 days from now (6 days after its time)', await exists(s10.id))
await purge(18)
check('… purged 18 days from now (8 days after its time)', !(await exists(s10.id)))
if (!enabled) await db.exec(`create or replace function private.draft_series_purge_enabled() returns boolean language sql stable set search_path = '' as $$ select false $$`)

section('Rollback')
const EO = await saveMatch(COACH, slot(24), {})
const openedId = (await seriesOf(EO)).id
await claim(COACH, openedId)
const pendingId = (await seriesOf(await saveMatch(COACH, slot(28), {}))).id
await db.exec(RB)
check('the rollback applies', true)
check('re-running it changes nothing', (await fails(() => db.exec(RB))) === null)
check('the auto series never opened are gone, the opened ones stay as plain series',
  !(await exists(pendingId)) && (await exists(openedId)))
check('the columns, the table and the functions are gone',
  !(await one(`select 1 as x from information_schema.columns where table_name = 'draft_series' and column_name in ('auto', 'scheduled_at', 'opened_at')`))
  && !(await one(`select to_regclass('public.draft_series_links') as t`)).t
  && !(await one(`select to_regprocedure('public.draft_series_gate(text,text)') as f`)).f
  && !(await one(`select to_regprocedure('private.draft_autolink(uuid,boolean)') as f`)).f)
const ER = await saveMatch(COACH, slot(30), {})
check('a new scrim creates no series any more', !(await one('select 1 as x from public.draft_series where event_id = $1', [ER])))
check('create_draft_series still works', !!(await as(PLAYER, () => one('select public.create_draft_series($1, $2::jsonb) as r', [ER, JSON.stringify({ format: 'bo1', fearless: 'complet', sideAGame1: 'blue', teamBName: 'X' })]))).r.id)
check('the migration applies again after the rollback', (await fails(() => db.exec(MIG))) === null)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
