#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210214500_shared_reviews.sql (a player sends a review to their coach:
 * public.shared_reviews, share_review, unshare_review, the rate limit, the notifications) and its rollback, on a
 * throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-shared-reviews.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261210214500_shared_reviews.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261210214500_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
/** The SQLSTATE of a failure ('OK' when it passes). */
async function code(fn) {
  try { await fn(); return 'OK' } catch (e) { await db.exec('rollback').catch(() => {}); return e.code ?? e.message }
}

// ── Migration ───────────────────────────────────────────────────────────────────────────────────────────────────────
section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), ANALYST = u(3), MANAGER = u(4), P1 = u(5), P2 = u(6), OUTSIDER = u(7), OWNER2 = u(8), COACH2 = u(9), TRY = u(10)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, COACH, ANALYST, MANAGER, P1, P2, OUTSIDER, OWNER2, COACH2, TRY]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'coach', 'Coach'), ($1, $4, 'analyst', 'Analyst'), ($1, $5, 'manager', 'Manager'),
  ($1, $6, 'player', 'Pseudo1'), ($1, $7, 'player', 'Pseudo2'),
  ($8, $9, 'owner', 'Owner2'), ($8, $10, 'player', 'Out'), ($8, $6, 'player', 'Pseudo1')`,
[G, OWNER, COACH, ANALYST, MANAGER, P1, P2, G2, OWNER2, OUTSIDER])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'Try')`, [G, TRY])
await db.query(`update public.group_members set roles = '{tryout}' where group_id = $1 and user_id = $2`, [G, TRY]).catch(() => {})

const VIDEO = 'dQw4w9WgXcQ'
const NOTES = [
  { time: '2:14', note: 'Push mid avant de move', sec: 134, kind: 'moment' },
  { time: '6:40', note: 'Face-check sans vision', sec: 400.7, kind: 'mistake', extra: 'dropped' },
  { time: '9:00', note: 'Une note simple', sec: null },
]
const send = (user, o = {}) => as(user, async () => (await one(
  'select public.share_review($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb) as r',
  [o.group ?? G, o.task ?? null, o.source ?? 'external', o.ref ?? 'ref1', o.title ?? 'Finale LEC — Caps Azir', o.video ?? VIDEO,
    o.start ?? null, JSON.stringify(o.notes ?? NOTES), o.analysis ?? 'Je force trop les trades.', o.matchId ?? null,
    o.meta === undefined ? null : JSON.stringify(o.meta)])).r)
const unshare = (user, id) => as(user, () => db.query('select public.unshare_review($1)', [id]))
const visible = (user) => as(user, async () => (await all('select id from public.shared_reviews order by created_at')).map((r) => r.id))
const notifs = (user) => all(`select * from public.notifications where user_id = $1 and type = 'review_shared'`, [user])
const resetSends = () => db.query('delete from private.shared_review_sends')

// ── Sending ─────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Sending directly to the coach')
const r1 = await send(P1)
check('a player sends: a row, created', !!r1?.id && r1.created === true && r1.taskDone === false)
const row1 = await one('select * from public.shared_reviews where id = $1', [r1.id])
check('the sender and group are the server\'s', row1.sender_id === P1 && row1.group_id === G)
check('the notes are rebuilt: known keys only, the second floored', JSON.stringify(row1.notes[1]) === JSON.stringify({ sec: 400, kind: 'mistake', note: 'Face-check sans vision', time: '6:40' })
  || (row1.notes[1].sec === 400 && row1.notes[1].kind === 'mistake' && !('extra' in row1.notes[1])), JSON.stringify(row1.notes[1]))
check('a note without second keeps none', !('sec' in row1.notes[2]) && !('kind' in row1.notes[2]))
check('the coach is notified (the owner is not, a coach exists)', (await notifs(COACH)).length === 1 && (await notifs(OWNER)).length === 0)
const n1 = (await notifs(COACH))[0]
check('the notification names the sender and links to the coach view', n1.data.senderName === 'Pseudo1' && n1.data.sharedReviewId === r1.id && n1.link === `/coaching?tab=vod&vodView=shared&shared=${r1.id}`)
check('the sender is never notified', (await notifs(P1)).length === 0)
const r1b = await send(P1, { analysis: 'Mis à jour', title: 'Finale LEC v2' })
check('sending the same review again updates the same row', r1b.id === r1.id && r1b.created === false)
check('… without notifying again', (await notifs(COACH)).length === 1)
check('… with the new text', (await one('select analysis, title from public.shared_reviews where id = $1', [r1.id])).analysis === 'Mis à jour')
const rTry = await send(TRY, { ref: 'tryref' })
check('a trial player (roster role tryout) may send', !!rTry?.id)

section('Who may read')
check('the sender reads it', (await visible(P1)).includes(r1.id))
check('the coach reads it', (await visible(COACH)).includes(r1.id))
check('the owner reads it', (await visible(OWNER)).includes(r1.id))
check('the analyst (staff) reads it', (await visible(ANALYST)).includes(r1.id))
check('the manager (not staff) does not', !(await visible(MANAGER)).includes(r1.id))
check('another player of the group does not', !(await visible(P2)).includes(r1.id))
check('the staff of another group does not', !(await visible(OWNER2)).includes(r1.id))
check('a member of another group does not', (await visible(OUTSIDER)).length === 0)
check('anon reads nothing', (await fails(() => asAnon(() => db.query('select * from public.shared_reviews')))) !== null)

section('Who may write')
check('a client cannot insert', (await code(() => as(P1, () => db.query(`insert into public.shared_reviews (group_id, sender_id, source, local_ref, title, youtube_video_id) values ($1, $2, 'external', 'x', 't', $3)`, [G, P1, VIDEO])))) === '42501')
check('a client cannot update (even the sender)', (await code(() => as(P1, () => db.query(`update public.shared_reviews set title = 'x' where id = $1`, [r1.id])))) === '42501')
check('a client cannot delete (even the sender)', (await code(() => as(P1, () => db.query('delete from public.shared_reviews where id = $1', [r1.id])))) === '42501')
check('the coach cannot delete', (await code(() => as(COACH, () => db.query('delete from public.shared_reviews where id = $1', [r1.id])))) === '42501')
check('the manager cannot send (does not play)', (await code(() => send(MANAGER, { ref: 'm' }))) === '42501')
check('the coach cannot send (does not play)', (await code(() => send(COACH, { ref: 'c' }))) === '42501')
check('a non-member cannot send to the group', (await code(() => send(OUTSIDER, { ref: 'o' }))) === '42501')
check('signed out → 42501', (await code(() => send('', { ref: 's' }))) === '42501')
check('anon cannot call share_review', (await fails(() => asAnon(() => db.query("select public.share_review($1, null, 'external', 'a', 't', $2, null, '[]'::jsonb, '', null, null)", [G, VIDEO])))) !== null)
check('the private send log is out of reach', (await fails(() => as(P1, () => db.query('select * from private.shared_review_sends')))) !== null)

section('Inputs')
await resetSends()
const bad = async (label, o) => check(`${label} → 22023`, (await code(() => send(P1, { ref: 'bad', ...o }))) === '22023')
await bad('a 10-character video id', { video: 'dQw4w9WgXc' })
await bad('a video id with a slash', { video: 'dQw4w9WgX/Q' })
await bad('an empty title', { title: '   ' })
await bad('a 201-character title', { title: 'x'.repeat(201) })
await bad('a bad local ref', { ref: '../etc' })
await bad('an unknown source', { source: 'rofl' })
await bad('a bad match id', { matchId: 'EUW1_12; drop' })
await bad('a negative start', { start: -1 })
await bad('notes that are an object', { notes: { a: 1 } })
await bad('301 notes', { notes: Array.from({ length: 301 }, (_, i) => ({ note: `n${i}` })) })
await bad('a note without text', { notes: [{ time: '1:00', note: '  ' }] })
await bad('a note of 2,001 characters', { notes: [{ note: 'x'.repeat(2001) }] })
await bad('a note whose second is text', { notes: [{ note: 'a', sec: '12' }] })
await bad('a note past 24 h', { notes: [{ note: 'a', sec: 86401 }] })
await bad('an unknown kind', { notes: [{ note: 'a', kind: 'html' }] })
await bad('a note that is a string', { notes: ['hello'] })
await bad('an analysis of 8,001 characters', { analysis: 'x'.repeat(8001) })
await bad('meta as an array', { meta: [1] })
await bad('meta over 2 KB', { meta: { a: 'x'.repeat(2100) } })
check('nothing was stored by the bad sends', (await one(`select count(*)::int as n from public.shared_reviews where local_ref = 'bad'`)).n === 0)

// ── Tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Completing a task')
await resetSends()
const newTask = async (assignee, by, title = 'Review ta game vs KC', group = G) =>
  (await as(by, () => one('insert into public.tasks (group_id, title, assignee_id) values ($1, $2, $3) returning id', [group, title, assignee]))).id
const T1 = await newTask(P1, MANAGER, 'Review la game 3')
const rT = await send(P1, { ref: 'ref2', task: T1 })
check('attached to my open task: the task is done', rT.taskDone === true && (await one('select status from public.tasks where id = $1', [T1])).status === 'done')
check('the row keeps the task', (await one('select task_id from public.shared_reviews where id = $1', [rT.id])).task_id === T1)
check('the coach is told (with the task\'s title)', (await notifs(COACH)).some((n) => n.data.sharedReviewId === rT.id && n.data.taskTitle === 'Review la game 3'))
check('the manager who created the task is not staff: not told', (await notifs(MANAGER)).length === 0)
const T2 = await newTask(P1, ANALYST, 'Vidéo du teamfight')
const rT2 = await send(P1, { ref: 'ref3', task: T2 })
check('the analyst who created the task is told too', (await notifs(ANALYST)).some((n) => n.data.sharedReviewId === rT2.id))
check('a done task cannot be attached again', (await code(() => send(P1, { ref: 'ref4', task: T1 }))) === 'P0002')
const TP2 = await newTask(P2, COACH)
check('another player\'s task → P0002', (await code(() => send(P1, { ref: 'ref5', task: TP2 }))) === 'P0002')
check('… and it stays open', (await one('select status from public.tasks where id = $1', [TP2])).status === 'open')
const TG2 = await newTask(P1, OWNER2, 'autre groupe', G2)
check('my task of another group → P0002', (await code(() => send(P1, { ref: 'ref6', task: TG2 }))) === 'P0002')
const RR = (await as(P1, () => one(`select public.request_review($1, 'EUW1_123456', 'Jhin', 'le teamfight à 14:00') as n`, [G]))).n
const rrTask = (await one(`select id from public.tasks where kind = 'review_request' and assignee_id = $1 limit 1`, [COACH])).id
check('a review request (the coach\'s task) cannot be completed by the player', RR >= 1 && (await code(() => send(P1, { ref: 'ref7', task: rrTask }))) === 'P0002')
check('the coach cannot complete it by « sending » either', (await code(() => send(COACH, { ref: 'ref8', task: rrTask }))) === '42501')

section('Taking it back')
await unshare(P1, rT.id)
check('the sender takes it back: the row is gone', !(await visible(COACH)).includes(rT.id))
check('the task it completed is open again', (await one('select status from public.tasks where id = $1', [T1])).status === 'open')
check('the coaches\' notifications about it are deleted', !(await notifs(COACH)).some((n) => n.data.sharedReviewId === rT.id))
check('the other notifications stay', (await notifs(COACH)).some((n) => n.data.sharedReviewId === r1.id))
check('the coach cannot take it back', (await code(() => unshare(COACH, rT2.id))) === 'P0002')
check('another player cannot', (await code(() => unshare(P2, rT2.id))) === 'P0002')
check('an unknown id → P0002', (await code(() => unshare(P1, u(999)))) === 'P0002')
check('anon cannot call unshare_review', (await fails(() => asAnon(() => db.query('select public.unshare_review($1)', [rT2.id])))) !== null)
check('the task can then be completed by another review', (await send(P1, { ref: 'ref9', task: T1 })).taskDone === true)

section('When the sender leaves')
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, TRY])
check('the staff no longer reads a review of a member who left', !(await visible(COACH)).includes(rTry.id))
check('the sender still reads it (and may take it back)', (await visible(TRY)).includes(rTry.id))

section('No coach in the group')
await resetSends()
const r2 = await send(P1, { group: G2, ref: 'g2' })
check('the owner is told when there is no coach', (await all(`select 1 from public.notifications where user_id = $1 and type = 'review_shared'`, [OWNER2])).length === 1 && !!r2.id)
check('the review of G2 stays out of G\'s staff view', !(await visible(COACH)).includes(r2.id) && (await visible(OWNER2)).includes(r2.id))

section('Muted type')
await db.query(`insert into public.notification_prefs (user_id, muted_types) values ($1, '{review_shared}') on conflict (user_id) do update set muted_types = '{review_shared}'`, [COACH])
const before = (await notifs(COACH)).length
await send(P1, { ref: 'muted' })
check('a coach who muted the type is not told', (await notifs(COACH)).length === before)

// ── Abuse ───────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rate limit')
await resetSends()
let sent = 0
for (let i = 0; i < 10; i++) if ((await code(() => send(P2, { ref: `burst${i}` }))) === 'OK') sent++
check('10 sends in an hour pass', sent === 10)
check('the 11th → 54000', (await code(() => send(P2, { ref: 'burst10' }))) === '54000')
check('updating an already sent review counts too', (await code(() => send(P2, { ref: 'burst0' }))) === '54000')
check('taking back does not give a send back', await (async () => {
  const id = (await one(`select id from public.shared_reviews where sender_id = $1 and local_ref = 'burst1'`, [P2])).id
  await unshare(P2, id)
  return (await code(() => send(P2, { ref: 'burst1' }))) === '54000'
})())
await db.query(`update private.shared_review_sends set sent_at = now() - interval '2 hours' where sender_id = $1`, [P2])
check('an hour later, sends pass again', (await code(() => send(P2, { ref: 'burst11' }))) === 'OK')
await db.query(`insert into private.shared_review_sends (sender_id, sent_at) select $1, now() - interval '3 hours' from generate_series(1, 40)`, [P2])
check('40 sends in a day → 54000', (await code(() => send(P2, { ref: 'burst12' }))) === '54000')
await db.query(`update private.shared_review_sends set sent_at = now() - interval '3 days' where sender_id = $1`, [P2])
check('older sends are forgotten (and pruned)', (await code(() => send(P2, { ref: 'burst13' }))) === 'OK'
  && (await one(`select count(*)::int as n from private.shared_review_sends where sender_id = $1 and sent_at < now() - interval '2 days'`, [P2])).n === 0)
check('one player\'s limit does not stop another', (await code(() => send(P1, { ref: 'other' }))) === 'OK')

section('Stock per group')
await resetSends()
await db.query(`insert into public.shared_reviews (group_id, sender_id, source, local_ref, title, youtube_video_id)
  select $1, $2, 'external', 'stock' || g, 't', $3 from generate_series(1, 100) g`, [G, P2, VIDEO])
check('a 101st review in the group → 54000', (await code(() => send(P2, { ref: 'stock-new' }))) === '54000')
check('updating one of the 100 passes', (await code(() => send(P2, { ref: 'stock1' }))) === 'OK')

section('Deletions')
await db.query('delete from auth.users where id = $1', [P2])
check('a deleted account takes its reviews and sends with it', (await one('select count(*)::int as n from public.shared_reviews where sender_id = $1', [P2])).n === 0
  && (await one('select count(*)::int as n from private.shared_review_sends where sender_id = $1', [P2])).n === 0)
const T3 = await newTask(P1, COACH)
const rT3 = await send(P1, { ref: 'deltask', task: T3 })
await db.query('delete from public.tasks where id = $1', [T3])
check('a deleted task leaves the review in place, unattached', (await one('select task_id from public.shared_reviews where id = $1', [rT3.id])).task_id === null)

// ── Coach notes ────────────────────────────────────────────────────────────────────────────────────────────────────
section('Coach notes')
await resetSends()
const rv = await send(P1, { ref: 'coachnotes' })
const addNote = (user, review, sec = 100, note = 'Ward le pixel avant de push', kind = null) =>
  as(user, async () => (await one('select public.add_shared_review_note($1, $2, $3, $4) as id', [review, sec, kind, note])).id)
const editNote = (user, id, sec, note, kind = null) => as(user, () => db.query('select public.update_shared_review_note($1, $2, $3, $4)', [id, sec, kind, note]))
const delNote = (user, id) => as(user, () => db.query('select public.delete_shared_review_note($1)', [id]))
const notesSeen = (user, review) => as(user, async () => (await all('select id, note from public.shared_review_notes where review_id = $1 order by sec', [review])))
const senderNotifs = () => all(`select * from public.notifications where user_id = $1 and type = 'review_coach_note'`, [P1])
const cn1 = await addNote(COACH, rv.id, 120, 'Ward le pixel avant de push', 'mistake')
check('the coach adds a note', !!cn1)
check('the owner and the analyst (staff) may add too', !!(await addNote(OWNER, rv.id, 200)) && !!(await addNote(ANALYST, rv.id, 300)))
check('the sender reads the coach notes', (await notesSeen(P1, rv.id)).length === 3)
check('the coach reads them', (await notesSeen(COACH, rv.id)).length === 3)
check('another player does not', (await notesSeen(P2, rv.id)).length === 0)
check('the manager does not', (await notesSeen(MANAGER, rv.id)).length === 0)
check('the staff of another group does not', (await notesSeen(OWNER2, rv.id)).length === 0)
check('the manager cannot add → 42501', (await code(() => addNote(MANAGER, rv.id))) === '42501')
check('another player cannot add → 42501', (await code(() => addNote(P2, rv.id))) === '42501')
check('the staff of another group cannot add → 42501', (await code(() => addNote(OWNER2, rv.id))) === '42501')
check('an unknown review → P0002', (await code(() => addNote(COACH, u(998)))) === 'P0002')
check('a client cannot insert directly', (await code(() => as(COACH, () => db.query(`insert into public.shared_review_notes (review_id, author_id, sec, note) values ($1, $2, 1, 'x')`, [rv.id, COACH])))) === '42501')
check('a client cannot update directly', (await code(() => as(COACH, () => db.query(`update public.shared_review_notes set note = 'x' where id = $1`, [cn1])))) === '42501')
check('anon cannot add', (await fails(() => asAnon(() => db.query('select public.add_shared_review_note($1, 1, null, $2)', [rv.id, 'x'])))) !== null)
const badNote = async (label, sec, note, kind = null) => check(`${label} → 22023`, (await code(() => addNote(COACH, rv.id, sec, note, kind))) === '22023')
await badNote('an empty note', 10, '   ')
await badNote('a note of 2,001 characters', 10, 'x'.repeat(2001))
await badNote('a negative second', -1, 'a')
await badNote('past 24 h', 86401, 'a')
await badNote('an unknown kind', 10, 'a', 'html')
const ns = await senderNotifs()
check('the sender is told, one unread line per review (replaced at each note)', ns.length === 1 && ns[0].data.sharedReviewId === rv.id && ns[0].data.count === 3)
check('… with the last author', ns[0].data.coachName === 'Analyst' && ns[0].link === `/coaching?tab=vod&vodView=shared&shared=${rv.id}`)
await db.query(`update public.notifications set read = true where user_id = $1 and type = 'review_coach_note'`, [P1])
await addNote(COACH, rv.id, 400)
check('a read line stays; a new unread one comes', (await senderNotifs()).length === 2)
await editNote(COACH, cn1, 125, 'Ward le pixel puis push', 'moment')
check('the author edits their note', (await one('select note, sec, kind from public.shared_review_notes where id = $1', [cn1])).note === 'Ward le pixel puis push')
check('another staff member cannot edit it → P0002', (await code(() => editNote(OWNER, cn1, 1, 'x'))) === 'P0002')
check('the sender cannot edit it → P0002', (await code(() => editNote(P1, cn1, 1, 'x'))) === 'P0002')
check('another staff member cannot delete it → P0002', (await code(() => delNote(OWNER, cn1))) === 'P0002')
await delNote(COACH, cn1)
check('the author deletes it', (await notesSeen(COACH, rv.id)).every((n) => n.id !== cn1))
const rvUpd = await send(P1, { ref: 'coachnotes', analysis: 'v2' })
check('the player sending again keeps the coach notes', rvUpd.id === rv.id && (await notesSeen(P1, rv.id)).length === 3)

section('Coach notes: abuse')
await db.query('delete from private.shared_review_note_writes')
let wrote = 0
for (let i = 0; i < 60; i++) if ((await code(() => addNote(OWNER, rv.id, i))) === 'OK') wrote++
check('60 writes an hour pass', wrote === 60)
check('the 61st → 54000', (await code(() => addNote(OWNER, rv.id, 61))) === '54000')
check('another coach still writes', (await code(() => addNote(COACH, rv.id, 62))) === 'OK')
await db.query(`update private.shared_review_note_writes set written_at = now() - interval '2 hours'`)
await db.query(`insert into private.shared_review_note_writes (author_id, written_at) select $1, now() - interval '3 hours' from generate_series(1, 240)`, [OWNER])
check('300 writes a day → 54000', (await code(() => addNote(OWNER, rv.id, 63))) === '54000')
await db.query('delete from private.shared_review_note_writes')
await db.query(`insert into public.shared_review_notes (review_id, author_id, sec, note) select $1, $2, g, 'n' from generate_series(1, 300 - (select count(*)::int from public.shared_review_notes where review_id = $1)) g`, [rv.id, ANALYST])
check('300 notes on a review → 54000', (await code(() => addNote(COACH, rv.id, 64))) === '54000')

section('Coach notes: the review goes')
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G2, P1]) // (P1 stays in G)
const rv2 = await send(P1, { ref: 'coachnotes2' })
const cn2 = await addNote(COACH, rv2.id, 10)
await unshare(P1, rv2.id)
check('taking the review back deletes its notes and the sender\'s coach-note line', (await one('select count(*)::int as n from public.shared_review_notes where id = $1', [cn2])).n === 0
  && !(await senderNotifs()).some((n) => n.data.sharedReviewId === rv2.id))
const rv3 = await send(P1, { ref: 'coachnotes3' })
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, P1])
check('a sender who left: the staff can no longer add → 42501', (await code(() => addNote(COACH, rv3.id))) === '42501')

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────────
section('Rollback')
err = await fails(() => db.exec(rollback))
check('the rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('the rollback re-runs', err === null, err)
check('the tables and functions are gone', Object.values(await one(`select to_regclass('public.shared_reviews') is null as a, to_regprocedure('public.unshare_review(uuid)') is null as b, to_regclass('private.shared_review_sends') is null as c, to_regclass('public.shared_review_notes') is null as d, to_regprocedure('public.add_shared_review_note(uuid, integer, text, text)') is null as e`)).every(Boolean))
check('no review_shared / review_coach_note notification is left', (await one(`select count(*)::int as n from public.notifications where type in ('review_shared', 'review_coach_note')`)).n === 0)
check('an ordinary notification still inserts', (await fails(() => db.query(`insert into public.notifications (user_id, type, data) values ($1, 'task_assigned', '{}')`, [COACH]))) === null)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
