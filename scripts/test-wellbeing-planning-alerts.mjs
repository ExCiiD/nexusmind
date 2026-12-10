#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261207120000_wellbeing_planning_alerts.sql (Bien-être : alertes sur le
 * planning, DECISIONS 07/12), 20261207120100_wellbeing_planning_alerts_on.sql (turns it on) and their rollbacks, on a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-wellbeing-planning-alerts.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261207120000_wellbeing_planning_alerts.sql'
const ON = '20261207120100_wellbeing_planning_alerts_on.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const migrationOn = forPglite(readFileSync(join(migDir, ON), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261207120000_rollback.sql'), 'utf-8')
const rollbackOn = readFileSync(join(repo, 'supabase/rollback/20261207120100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

// A fixed clock (audit V2 lot 10/12): the scenario places events N hours from now, and the question goes out « la veille
// à 10:00 Paris », so the outcome depended on the hour the test ran (green at 13:00, red at 04:15 Paris). PGlite reads
// the time through Date.now (emscripten's clock), so now() in SQL and Date.now() here both start at TEST_AT, a Thursday
// 13:00 Paris, and run on from there. WELLBEING_TEST_AT=<ISO time> replays another hour.
const TEST_AT = Date.parse(process.env.WELLBEING_TEST_AT ?? '2026-12-10T12:00:00Z')
const realNow = Date.now.bind(Date)
const clockOffset = TEST_AT - realNow()
Date.now = () => realNow() + clockOffset

const db = await openPglite(pgliteDir)
const dbNow = (await db.query('select now() as n')).rows[0].n.getTime()
if (Math.abs(dbNow - TEST_AT) > 60_000) { console.error(`The fixed clock did not reach PGlite (${new Date(dbNow).toISOString()}).`); process.exit(2) }
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const asTry = (user, sql, params, role) => as(user, async () => { try { return { rows: (await db.query(sql, params)).rows } } catch (e) { return { error: e.message } } }, role)

// ── Seed ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const id = (n) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`
const [OWNER, COACH, MANAGER, P, Q, ANALYST] = [1, 2, 3, 4, 5, 6].map(id)
const G = '1000000a-0000-0000-0000-00000000000c'
for (const u of [OWNER, COACH, MANAGER, P, Q, ANALYST]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2)`, [G, OWNER])
const member = (u, role, name) => db.query(
  `insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, $3, $4)
   on conflict (group_id, user_id) do update set role = excluded.role, display_name = excluded.display_name`, [G, u, role, name])
await member(OWNER, 'owner', 'Owner')
await member(COACH, 'coach', 'Coach')
await member(MANAGER, 'manager', 'Manager')
await member(P, 'player', 'Kaito')
await member(Q, 'player', 'Rook')
await member(ANALYST, 'analyst', 'Analyst')
for (const u of [P, Q]) await as(u, () => db.query(`select public.set_wellbeing_consent(true, 'v0.3')`))
await db.query(`insert into public.group_sharing (group_id, user_id, share_wellbeing) values ($1, $2, true), ($1, $3, false)
  on conflict (group_id, user_id) do update set share_wellbeing = excluded.share_wellbeing`, [G, P, Q])

const event = async (kind, title, hoursFromNow, scope = 'whole_team') => (await one(
  `insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by, attendee_scope)
   values ($1, $2, $3, now() + make_interval(mins => $4), now() + make_interval(mins => $4 + 120), $5, $6) returning id`,
  [G, kind, title, Math.round(hoursFromNow * 60), OWNER, scope])).id
const scrimFor = async (eventId, title) => (await one(
  `insert into public.scrims (group_id, title, scheduled_at, created_by, calendar_event_id)
   select group_id, $2, starts_at, created_by, id from public.calendar_events where id = $1 returning id`, [eventId, title])).id
const checkin = (u, e, m, s) => db.query('insert into public.wellbeing_checkins (user_id, energy, mood, sleep) values ($1, $2, $3, $4)', [u, e, m, s])
const notes = (type, user) => all(`select user_id, data from public.notifications where type = $1 ${user ? 'and user_id = $2' : ''} order by created_at`, user ? [type, user] : [type])
const alertOf = (eventId, u) => one('select * from public.wellbeing_event_alerts where event_id = $1 and user_id = $2', [eventId, u])

const S1 = await event('scrim', 'Scrim vs Iron Wolves', 20)
const S1_SCRIM = await scrimFor(S1, 'Scrim vs Iron Wolves')
const FAR = await event('team_review', 'Review far away', 60)
const REST = await event('rest', 'Repos', 10)
const STAFF_ONLY = await event('meeting', 'Staff meeting', 12, 'all_staff')

// ── Migration ──────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)
check('the job is scheduled every 15 min (in the migration, pg_cron only)', migration.includes(`cron.schedule('wellbeing-planning-checks', '*/15 * * * *'`))

section('Audit v2 B3: the scale the app may offer')
check('wellbeing_scale answers min 0 to a signed-in user', JSON.stringify((await asTry(P, 'select public.wellbeing_scale() as s')).rows?.[0]?.s) === '{"max":5,"min":0}')
check('not to anon', /permission denied/.test((await asTry(null, 'select public.wellbeing_scale()', [], 'anon')).error ?? ''))

section('Scale 0-5')
check('a 0 is accepted', (await fails(() => checkin(Q, 3, 3, 3).then(() => db.query('update public.wellbeing_checkins set mood = 0 where user_id = $1', [Q]))) === null))
check('-1 is refused', /check/.test((await fails(() => checkin(Q, -1, 3, 3))) ?? ''))
check('6 is refused', /check/.test((await fails(() => checkin(Q, 3, 6, 3))) ?? ''))
await db.query('delete from public.wellbeing_checkins')

section('Off until enabled')
await checkin(P, 3, 0, 3)
check('OFF: a 0 opens no alert', (await one('select count(*)::int as n from public.wellbeing_event_alerts')).n === 0)
check('OFF: the job returns at once', (await one('select public.run_wellbeing_planning_checks() as r')).r.enabled === false)
check('switch is stable, not immutable', (await one(`select provolatile as v from pg_proc where proname = 'wellbeing_alerts_enabled'`)).v === 's')
for (const role of ['anon', 'authenticated']) {
  const r = await asTry(P, 'select public.run_wellbeing_planning_checks()', [], role)
  check(`${role} cannot run the job`, /permission denied/.test(r.error ?? ''), JSON.stringify(r))
}
await db.query('delete from public.wellbeing_checkins')

section('Paris times')
const ts = async (fn, at) => (await one(`select private.${fn}($1::timestamptz) as t`, [at])).t.toISOString()
check('question: the day before at 10:00 Paris', await ts('wellbeing_prompt_at', '2026-12-10T18:00:00+01:00') === '2026-12-09T09:00:00.000Z')
check('deadline of a morning event: the previous evening 22:00 Paris', await ts('wellbeing_deadline_at', '2026-12-10T09:00:00+01:00') === '2026-12-09T21:00:00.000Z')
check('deadline of an afternoon event: 3 h before', await ts('wellbeing_deadline_at', '2026-12-10T18:00:00+01:00') === '2026-12-10T14:00:00.000Z')
check('summer time handled', await ts('wellbeing_deadline_at', '2026-07-10T09:00:00+02:00') === '2026-07-09T20:00:00.000Z')

err = await fails(() => db.exec(migrationOn))
check(`${ON} applies and re-runs`, err === null && (await fails(() => db.exec(migrationOn))) === null, err)

section('Critical (0) within the 48 h before an event')
await checkin(P, 3, 0, 4)
const a1 = await alertOf(S1, P)
check('the scrim of tomorrow gets an alert', !!a1 && a1.outcome === null && a1.group_id === G)
check('an event 60 h later does not', !(await alertOf(FAR, P)))
check('a rest slot does not', !(await alertOf(REST, P)))
check('an event the player is not in does not', !(await alertOf(STAFF_ONLY, P)))
check('the alert row holds no state nor value', !Object.keys(a1).some((k) => /mood|energy|sleep|value|state/.test(k)), Object.keys(a1).join(','))
let atRisk = await notes('wellbeing_event_at_risk')
check('coach and manager are told, not the owner (a manager exists), not the analyst, not the player',
  atRisk.map((n) => n.user_id).sort().join() === [COACH, MANAGER].sort().join(), JSON.stringify(atRisk.map((n) => n.user_id)))
check('shared: the notice names the state and value', atRisk[0].data.shared === true && JSON.stringify(atRisk[0].data.states) === '[{"state":"mood","value":0}]'
  && atRisk[0].data.playerName === 'Kaito' && atRisk[0].data.eventId === S1)
await checkin(P, 3, 0, 4)
check('a second 0 does not repeat the notice', (await notes('wellbeing_event_at_risk')).length === 2)

await checkin(Q, 0, 3, 3)
const qNotice = (await notes('wellbeing_event_at_risk')).filter((n) => n.data.playerId === Q)
check('not shared: « possible indisponibilité » only, no state', qNotice.length === 2 && qNotice.every((n) => n.data.shared === false && !('states' in n.data)),
  JSON.stringify(qNotice.map((n) => n.data)))

section('Who reads the alerts')
const readAs = async (u) => (await asTry(u, 'select user_id from public.wellbeing_event_alerts order by user_id')).rows?.map((r) => r.user_id) ?? []
const listAs = async (u) => (await asTry(u, 'select * from public.list_wellbeing_event_alerts($1) order by user_id', [G])).rows ?? []
check('Cyber W1: the table gives the staff nothing (answer, outcome_reason)', (await readAs(COACH)).length === 0 && (await readAs(MANAGER)).length === 0)
check('a player reads only theirs, with the answer', JSON.stringify(await readAs(Q)) === JSON.stringify([Q]))
const coachList = await listAs(COACH)
check('Cyber W1: the staff reads a neutral status, never the answer nor its reason', coachList.length === 2
  && coachList.every((x) => !('answer' in x) && !('outcome_reason' in x) && !('answered_at' in x)), JSON.stringify(coachList))
check('Cyber W2: coach and manager read them', (await listAs(MANAGER)).length === 2)
check('Cyber W2: not the analyst', (await listAs(ANALYST)).length === 0)
check('Cyber W2: not the owner while there is a manager', (await listAs(OWNER)).length === 0)
check('Cyber W2: a player lists only theirs', JSON.stringify((await listAs(Q)).map((x) => x.user_id)) === JSON.stringify([Q]))
check('Cyber W3: the index for the notices by player exists', (await one(`select count(*)::int as n from pg_indexes where indexname = 'notifications_wellbeing_player_idx'`)).n === 1)
check('a client cannot write an alert', /permission denied/.test((await asTry(P, `update public.wellbeing_event_alerts set outcome = 'recovered'`)).error ?? ''))
check('anon reads nothing', /permission denied/.test((await asTry(null, 'select * from public.wellbeing_event_alerts', [], 'anon')).error ?? ''))

section('Low (≤ 2): a suggestion to the staff, when shared')
await checkin(P, 2, 3, 3)
let low = await notes('wellbeing_low_suggestion')
check('coach and manager get one suggestion naming the next event', low.length === 2 && low[0].data.eventId === S1
  && JSON.stringify(low[0].data.states) === '[{"state":"energy","value":2}]', JSON.stringify(low.map((n) => n.data)))
await checkin(P, 1, 1, 3)
check('one a day', (await notes('wellbeing_low_suggestion')).length === 2)
await checkin(Q, 2, 2, 2)
check('nothing for a player who does not share', (await notes('wellbeing_low_suggestion')).filter((n) => n.data.playerId === Q).length === 0)

section('The question, the day before')
let r = (await one('select public.run_wellbeing_planning_checks() as r')).r
check('both players are asked', r.prompted === 2, JSON.stringify(r))
const ask = await notes('wellbeing_recovery_check', P)
check('the player gets « Tu vas mieux ? » with the deadline', ask.length === 1 && ask[0].data.alertId === a1.id && !!ask[0].data.deadlineAt)
const a1b = await alertOf(S1, P)
const startS1 = (await one('select starts_at from public.calendar_events where id = $1', [S1])).starts_at
check('deadline between 2 h after the question and 30 min before the event',
  a1b.deadline_at <= new Date(startS1.getTime() - 30 * 60_000) && a1b.deadline_at >= new Date(a1b.prompt_sent_at.getTime() + 2 * 3600_000 - 1000)
  || a1b.deadline_at.getTime() === startS1.getTime() - 30 * 60_000, `${a1b.prompt_sent_at.toISOString()} ${a1b.deadline_at.toISOString()} ${startS1.toISOString()}`)
const planned = await notes('wellbeing_scrim_cancel_planned')
check('auto-cancel planned: the staff gets « annulation prévue à » with the time', a1b.auto_cancel === (planned.length > 0)
  && planned.every((n) => n.data.cancelAt && n.data.alertId))
check('a second run asks nobody again', (await one('select public.run_wellbeing_planning_checks() as r')).r.prompted === 0)

section('Answers')
const answer = (u, alert, ans) => asTry(u, 'select public.answer_wellbeing_recovery($1, $2) as o', [alert, ans])
check('another player cannot answer', /NOT_FOUND/.test((await answer(Q, a1.id, 'yes')).error ?? ''))
check('an unknown answer is refused', /INVALID_ANSWER/.test((await answer(P, a1.id, 'maybe')).error ?? ''))
check('« Oui »: the event is back to normal', (await answer(P, a1.id, 'yes')).rows?.[0]?.o === 'recovered'
  && (await alertOf(S1, P)).outcome_by === P)
check('the staff is told', (await notes('wellbeing_event_cleared')).length === 2)

const aQ = await alertOf(S1, Q)
const keep = await asTry(COACH, 'select public.keep_wellbeing_scrim($1)', [aQ.id])
check('« Garder le scrim » by the coach', !keep.error && (await alertOf(S1, Q)).kept_by === COACH, keep.error)
check('a player cannot keep a scrim', /FORBIDDEN/.test((await asTry(P, 'select public.keep_wellbeing_scrim($1)', [aQ.id])).error ?? ''))
r = (await one('select public.run_wellbeing_planning_checks($1) as r', [new Date((await alertOf(S1, Q)).deadline_at.getTime() + 60_000)])).r
check('kept, no answer by the deadline: sub needed, the scrim stays', r.subNeeded === 1 && r.cancelled === 0
  && (await one('select status from public.scrims where id = $1', [S1_SCRIM])).status === 'planned', JSON.stringify(r))
const sub = (await notes('wellbeing_sub_needed')).filter((n) => n.data.playerId === Q)
check('the staff is told a sub is needed (no answer), without health data', sub.length === 2 && !('reason' in sub[0].data) && !('states' in sub[0].data))
check('the log: no answer, closed by the job', (await alertOf(S1, Q)).outcome_reason === 'no_answer' && (await alertOf(S1, Q)).outcome_by === null)
check('« Oui » after a sub was asked still clears it', (await answer(Q, aQ.id, 'yes')).rows?.[0]?.o === 'recovered')

section('No answer on a scrim: cancelled through the existing flow')
const S3 = await event('scrim', 'Scrim vs Valkyr', 10)
const S3_SCRIM = await scrimFor(S3, 'Scrim vs Valkyr')
await db.query(`delete from public.notifications where type = 'scrim_updated'`)
await checkin(P, 0, 0, 0)
check('a new 0 after « Oui » reopens the first alert', (await alertOf(S1, P)).outcome === null)
const a3 = await alertOf(S3, P)
check('and opens one on the new scrim', !!a3)
await db.query('select public.run_wellbeing_planning_checks()')
const a3b = await alertOf(S3, P)
check('asked, auto-cancel planned', a3b.prompt_sent_at !== null && a3b.auto_cancel === true, JSON.stringify(a3b))
r = (await one('select public.run_wellbeing_planning_checks($1) as r', [new Date(a3b.deadline_at.getTime() + 60_000)])).r
check('at the deadline the scrim is cancelled', r.cancelled >= 1 && (await one('select status from public.scrims where id = $1', [S3_SCRIM])).status === 'cancelled', JSON.stringify(r))
check('logged: cancelled, no answer, by the job', (await alertOf(S3, P)).outcome === 'cancelled' && (await alertOf(S3, P)).outcome_reason === 'no_answer' && (await alertOf(S3, P)).outcome_by === null)
const upd = await notes('scrim_updated')
check('every member is notified by the existing flow (null actor fixed)', upd.length === 6, String(upd.length))
check('the staff is told it was cancelled', (await notes('wellbeing_scrim_auto_cancelled')).length === 2)
check('no answer: a sub is asked for too', (await notes('wellbeing_sub_needed')).filter((n) => n.data.eventId === S3).length >= 2)
check('an answer after the cancellation is refused', /ALERT_CLOSED/.test((await answer(P, a3.id, 'yes')).error ?? ''))

section('Discord buttons')
await db.query(`insert into public.discord_user_links (discord_user_id, user_id) values ('999', $1)`, [P])
const a1c = await alertOf(S1, P)
check('authenticated cannot use the bot\'s function', /permission denied/.test((await asTry(P, `select public.answer_wellbeing_recovery_discord('999', $1, 'no')`, [a1c.id])).error ?? ''))
check('a Discord account that is not the player\'s cannot answer', /NOT_FOUND/.test((await asTry(null, `select public.answer_wellbeing_recovery_discord('111', $1, 'no')`, [a1c.id], 'service_role')).error ?? ''))
const viaBot = await asTry(null, `select public.answer_wellbeing_recovery_discord('999', $1, 'unsure') as o`, [a1c.id], 'service_role')
check('the linked account answers « Je ne sais pas » → sub needed', viaBot.rows?.[0]?.o === 'sub_needed' && (await alertOf(S1, P)).outcome_reason === 'answered_unsure', JSON.stringify(viaBot))

section('« Non »: like no answer, cancel planned, and a sub in every case (précision 07/12)')
// Only P is in these (Q's own 0 would cover them otherwise).
const onlyP = async (id) => { await db.query('insert into public.calendar_event_attendees (event_id, user_id) values ($1, $2)', [id, P]); return id }
const S4 = await onlyP(await event('scrim', 'Scrim vs Kitsune', 9, 'custom'))
const S4_SCRIM = await scrimFor(S4, 'Scrim vs Kitsune')
const S5 = await onlyP(await event('scrim', 'Scrim vs Aurora', 11, 'custom'))
const S5_SCRIM = await scrimFor(S5, 'Scrim vs Aurora')
const S6 = await onlyP(await event('scrim', 'Scrim vs Mistral', 12, 'custom'))
const S6_SCRIM = await scrimFor(S6, 'Scrim vs Mistral')
const R1 = await onlyP(await event('team_review', 'Review du mardi', 13, 'custom'))
await checkin(P, 0, 3, 3)
await db.query('select public.run_wellbeing_planning_checks()')
const subsFor = async (ev) => (await notes('wellbeing_sub_needed')).filter((n) => n.data.eventId === ev)
const a4 = await alertOf(S4, P)
let o = (await answer(P, a4.id, 'no')).rows?.[0]?.o
const a4b = await alertOf(S4, P)
check('« Non » on a scrim: sub asked at once, cancel planned in about 1 h, still greyed', o === 'sub_needed' && a4b.outcome === null && a4b.answer === 'no' && a4b.auto_cancel === true
  && Math.abs(a4b.deadline_at.getTime() - (Date.now() + 3600_000)) < 120_000 && (await subsFor(S4)).length === 2 && !('reason' in (await subsFor(S4))[0].data), JSON.stringify(a4b))
check('the staff gets « annulation prévue » with the time', (await notes('wellbeing_scrim_cancel_planned')).some((n) => n.data.eventId === S4 && n.data.cancelAt && !('reason' in n.data)))
check('« Je ne sais pas » after « Non » is refused', /ALERT_CLOSED/.test((await answer(P, a4.id, 'unsure')).error ?? ''))
r = (await one('select public.run_wellbeing_planning_checks($1) as r', [new Date(a4b.deadline_at.getTime() + 60_000)])).r
const a4c = await alertOf(S4, P)
check('at the time: the scrim is cancelled, logged « answered_no »', (await one('select status from public.scrims where id = $1', [S4_SCRIM])).status === 'cancelled'
  && a4c.outcome === 'cancelled' && a4c.outcome_reason === 'answered_no', JSON.stringify(a4c))
check('no second sub request', (await subsFor(S4)).length === 2)

const a5 = await alertOf(S5, P)
await answer(P, a5.id, 'no')
o = (await answer(P, a5.id, 'yes')).rows?.[0]?.o
const a5b = await alertOf(S5, P)
check('« Oui » after « Non »: back to normal at once, the cancel withdrawn', o === 'recovered' && a5b.deadline_at === null && a5b.auto_cancel === false)
// Past the « Non »'s 1 h, before the other questions' deadlines (2 h at the earliest).
await db.query('select public.run_wellbeing_planning_checks($1)', [new Date(Date.now() + 70 * 60_000)])
check('the scrim stays', (await one('select status from public.scrims where id = $1', [S5_SCRIM])).status === 'planned', JSON.stringify(await all('select outcome, outcome_reason, answer, auto_cancel, deadline_at, kept_at from public.wellbeing_event_alerts where event_id = $1', [S5])))
check('the staff is told « va mieux, maintenu »', (await notes('wellbeing_event_cleared')).filter((n) => n.data.eventId === S5).length === 2)

const a6 = await alertOf(S6, P)
await answer(P, a6.id, 'no')
check('« Garder le scrim » after « Non »: closed as sub needed, the scrim stays', !(await asTry(COACH, 'select public.keep_wellbeing_scrim($1)', [a6.id])).error
  && (await alertOf(S6, P)).outcome === 'sub_needed' && (await one('select status from public.scrims where id = $1', [S6_SCRIM])).status === 'planned')

const aR = await alertOf(R1, P)
o = (await answer(P, aR.id, 'no')).rows?.[0]?.o
check('« Non » on another kind: sub needed, nothing to cancel', o === 'sub_needed' && (await alertOf(R1, P)).outcome === 'sub_needed' && (await subsFor(R1)).length === 2)

section('An event moved away')
const MOVE = await event('team_review', 'Review', 30)
await checkin(Q, 0, 2, 2)
check('alert opened', !!(await alertOf(MOVE, Q)))
await db.query(`update public.calendar_events set starts_at = starts_at + interval '3 days', ends_at = ends_at + interval '3 days' where id = $1`, [MOVE])
await db.query('select public.run_wellbeing_planning_checks()')
check('moved 3 days later: the alert goes', !(await alertOf(MOVE, Q)))

section('Retention')
const kept = (await one('select count(*)::int as n from public.wellbeing_event_alerts')).n
r = (await one(`select public.run_wellbeing_planning_checks(now() + interval '20 days') as r`)).r
check('alerts stay 30 days after their event', r.purged === 0 && (await one('select count(*)::int as n from public.wellbeing_event_alerts')).n === kept, JSON.stringify(r))
r = (await one(`select public.run_wellbeing_planning_checks(now() + interval '40 days') as r`)).r
check('then are deleted', r.purged === kept && kept > 0, JSON.stringify(r))
await checkin(P, 0, 3, 3)

section('Cyber W1: no staff notice tells the answer')
const leaky = await all(`select type, data from public.notifications where type like 'wellbeing\\_%' and type <> 'wellbeing_alert' and (data ? 'reason' or data ? 'answer')`)
check('no wellbeing_* notice carries a reason or an answer', leaky.length === 0, JSON.stringify(leaky.slice(0, 3)))
const qStaff = await all(`select type, data from public.notifications where data->>'playerId' = $1 and user_id::text <> $1 and type like 'wellbeing\\_%'`, [Q])
check('a player who does not share: no state in any staff notice', qStaff.length > 0 && qStaff.every((n) => !('states' in n.data)), String(qStaff.length))
check('a player who does not share: no low suggestion at all', qStaff.every((n) => n.type !== 'wellbeing_low_suggestion'))
check('« Garder le scrim »: not the analyst', /FORBIDDEN/.test((await asTry(ANALYST, 'select public.keep_wellbeing_scrim($1)', [(await one('select id from public.wellbeing_event_alerts limit 1')).id])).error ?? ''))

section('Cyber W3: an alert error never fails the check-in')
await db.exec(`create or replace function private.wellbeing_low_suggestion(p_c public.wellbeing_checkins, p_now timestamptz)
  returns integer language plpgsql security definer set search_path = '' as $f$ begin raise exception 'boom'; end $f$`)
const before = (await one('select count(*)::int as n from public.wellbeing_checkins where user_id = $1', [P])).n
err = await fails(() => checkin(P, 2, 3, 3))
check('the check-in is saved all the same', err === null && (await one('select count(*)::int as n from public.wellbeing_checkins where user_id = $1', [P])).n === before + 1, err)
err = await fails(() => db.exec(migration))
check('the migration restores the function', err === null, err)

section('Consent')
const plainBefore = (await all(`select 1 from public.notifications where type in ('wellbeing_scrim_auto_cancelled', 'wellbeing_sub_needed')`)).length
await as(P, () => db.query('update public.group_sharing set share_wellbeing = false where group_id = $1 and user_id = $2', [G, P]))
check('Cyber W1: sharing off deletes every wellbeing notice about the player in the group', (await all(`select 1 from public.notifications where data->>'playerId' = $1 and type like 'wellbeing\\_%'`, [P])).length === 0)
check('the other player\'s notices stay', plainBefore > 0 && (await all(`select 1 from public.notifications where data->>'playerId' = $1 and type like 'wellbeing\\_%'`, [Q])).length > 0)
await as(Q, () => db.query(`select public.set_wellbeing_consent(false, 'v0.3')`))
check('withdrawal: the player\'s alerts are deleted', (await one('select count(*)::int as n from public.wellbeing_event_alerts where user_id = $1', [Q])).n === 0)
check('Cyber W1: withdrawal deletes every wellbeing notice about the player', (await all(`select 1 from public.notifications where data->>'playerId' = $1 and type like 'wellbeing\\_%'`, [Q])).length === 0)

section('Rollback')
err = await fails(() => db.exec(rollbackOn))
check('the switch rollback applies and re-runs', err === null && (await fails(() => db.exec(rollbackOn))) === null, err)
check('back OFF', (await one('select public.run_wellbeing_planning_checks() as r')).r.enabled === false)
err = await fails(() => db.exec(rollback))
check('the rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
check('0 values became 1', (await one('select min(least(energy, mood, sleep))::int as m from public.wellbeing_checkins')).m >= 1)
check('the 1-5 scale is back', /check/.test((await fails(() => checkin(P, 0, 3, 3))) ?? ''))
check('the scale function is gone (the app falls back to 1-5)', (await one(`select count(*)::int as n from pg_proc where proname = 'wellbeing_scale'`)).n === 0)
check('the table and the job are gone', (await one(`select to_regclass('public.wellbeing_event_alerts') as t`)).t === null
  && (await one(`select count(*)::int as n from cron.job where jobname = 'wellbeing-planning-checks'`)).n === 0)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
