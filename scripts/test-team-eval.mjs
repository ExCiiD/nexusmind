#!/usr/bin/env node
/**
 * Check of the team-play grid and the player evaluations (20261220100000_team_eval_grid_player_evals.sql, 12/12), on a
 * throw-away Postgres (PGlite 0.3.16) rebuilt from every migration before it. Never connects to production.
 *   the grid (members read, the trials' managers write, stable keys, archive not delete, caps, lane labels),
 *   the rounds (who creates, the player must be a member, the author is the caller, visibility, who changes it),
 *   the scores (only the author writes); the player reads nothing directly, only my_team_evaluations() (their visible
 *   rounds, without the author, while in the group); the grid is edited by the owner and the head coach only,
 *   another group sees nothing, Realtime, the rollback.
 * Usage: node scripts/test-team-eval.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const FILE = '20261220100000_team_eval_grid_player_evals.sql'
const MIG = forPglite(readFileSync(join(migDir, FILE), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261220100000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail).slice(0, 300)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < FILE))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

section('Migration')
let err = await fails(() => db.exec(MIG))
check('the migration applies after every other migration', err === null, err)
err = await fails(() => db.exec(MIG))
check('it re-runs', err === null, err)

const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), ASSIST = u(3), ANALYST = u(4), MANAGER = u(5), P1 = u(6), P2 = u(7), OUTSIDER = u(8), OWNER2 = u(9), LEAVER = u(10)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, COACH, ASSIST, ANALYST, MANAGER, P1, P2, OUTSIDER, OWNER2, LEAVER]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
const member = (g, user, roles) => db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', 'x', $3::text[])`, [g, user, roles])
await member(G, OWNER, ['owner']); await member(G, COACH, ['coach']); await member(G, ASSIST, ['coach'])
await db.query(`update public.group_members set coach_level = 'assistant' where group_id = $1 and user_id = $2`, [G, ASSIST])
await member(G, ANALYST, ['analyst']); await member(G, MANAGER, ['manager'])
await member(G, P1, ['starter']); await member(G, P2, ['sub']); await member(G, LEAVER, ['starter'])
await member(G2, OWNER2, ['owner'])

// ──────────────────────────────────────────────────────── the grid
section('Grid: members read, the trials managers write, no delete')
const fam = (g, key, label, pos = 0) => one(`insert into public.team_eval_families (group_id, key, label, position) values ($1, $2, $3, $4) returning *`, [g, key, label, pos])
const crit = (g, family, key, label, extra = {}) => one(`insert into public.team_eval_criteria (group_id, family_key, key, label, lane_labels, lanes, position) values ($1, $2, $3, $4, $5::jsonb, $6::text[], $7) returning *`,
  [g, family, key, label, extra.laneLabels ? JSON.stringify(extra.laneLabels) : null, extra.lanes ?? null, extra.position ?? 0])
const F1 = await as(COACH, () => fam(G, 'technical', 'Technical'))
check('the head coach creates a family, author stamped', F1?.created_by === COACH, F1)
check('the owner writes the grid', !(await fails(() => as(OWNER, () => fam(G, 'tactical', 'Tactical', 1)))) && !(await fails(() => as(OWNER, () => fam(G, 'communication', 'Communication', 2)))))
check('the manager and the assistant coach cannot (12/12: owner and head coach only)', !!(await fails(() => as(MANAGER, () => fam(G, 'mental', 'Mental'))))
  && !!(await fails(() => as(ASSIST, () => fam(G, 'mental', 'Mental'))))
  && (await as(MANAGER, () => db.query(`update public.team_eval_families set label = 'x' where group_id = $1`, [G]))).affectedRows === 0)
check('the analyst, a player and an outsider cannot', !!(await fails(() => as(ANALYST, () => fam(G, 'mental', 'Mental'))))
  && !!(await fails(() => as(P1, () => fam(G, 'mental', 'Mental')))) && !!(await fails(() => as(OUTSIDER, () => fam(G, 'mental', 'Mental')))))
check('another group\'s owner cannot write this grid', !!(await fails(() => as(OWNER2, () => fam(G, 'mental', 'Mental')))))
const C1 = await as(COACH, () => crit(G, 'technical', 'technical.mechanics', 'Mechanics', { laneLabels: { ADC: 'Mechanics (kiting, spacing, last hit)', TOP: 'Mechanics (spacing, reaction time)' } }))
check('a criterion with lane labels', C1?.lane_labels?.ADC === 'Mechanics (kiting, spacing, last hit)', C1)
check('a criterion for some lanes only', !(await fails(() => as(COACH, () => crit(G, 'tactical', 'tactical.jungle_tracking', 'Jungle tracking', { lanes: ['JUNGLE', 'SUPPORT'] })))))
check('a bad lane, a bad lane label, an unknown family are refused',
  !!(await fails(() => as(COACH, () => crit(G, 'tactical', 'tactical.x1', 'X', { lanes: ['BOT'] }))))
  && !!(await fails(() => as(COACH, () => crit(G, 'tactical', 'tactical.x2', 'X', { laneLabels: { BOT: 'x' } }))))
  && !!(await fails(() => as(COACH, () => crit(G, 'tactical', 'tactical.x3', 'X', { laneLabels: { ADC: '' } }))))
  && !!(await fails(() => as(COACH, () => crit(G, 'nope', 'nope.x', 'X')))))
check('a key that is not <family>.<slug> is refused', !!(await fails(() => as(COACH, () => crit(G, 'technical', 'Technical Mechanics', 'X'))))
  && !!(await fails(() => as(COACH, () => crit(G, 'technical', 'mechanics', 'X')))))
check('a label over 80 characters is refused', !!(await fails(() => as(COACH, () => crit(G, 'technical', 'technical.long', 'x'.repeat(81))))))
check('the same key twice in a group is refused', !!(await fails(() => as(COACH, () => crit(G, 'technical', 'technical.mechanics', 'Again')))))
check('every member reads the grid (a player too)', (await as(P1, () => all(`select key from public.team_eval_criteria where group_id = $1`, [G]))).length === 2)
check('an outsider and another group read nothing', (await as(OUTSIDER, () => all(`select 1 from public.team_eval_criteria`))).length === 0
  && (await as(OWNER2, () => all(`select 1 from public.team_eval_families`))).length === 0)
await as(COACH, () => db.query(`update public.team_eval_criteria set label = 'Mécanique', position = 5, family_key = 'tactical' where id = $1`, [C1.id]))
const C1b = await one(`select * from public.team_eval_criteria where id = $1`, [C1.id])
check('rename, reorder, move to another family: the key stays', C1b.label === 'Mécanique' && C1b.position === 5 && C1b.family_key === 'tactical' && C1b.key === 'technical.mechanics', C1b)
check('the key, the group and the author cannot change', !!(await fails(() => as(COACH, () => db.query(`update public.team_eval_criteria set key = 'technical.other' where id = $1`, [C1.id]))))
  && !!(await fails(() => as(COACH, () => db.query(`update public.team_eval_criteria set created_by = $2 where id = $1`, [C1.id, MANAGER])))))
await as(COACH, () => db.query(`update public.team_eval_criteria set archived_at = now() where id = $1`, [C1.id]))
check('a criterion is archived (kept, with its label)', (await one(`select archived_at is not null a from public.team_eval_criteria where id = $1`, [C1.id])).a)
await as(COACH, () => db.query(`delete from public.team_eval_criteria where id = $1`, [C1.id]))
check('nobody deletes a criterion (archive instead)', (await one(`select count(*)::int n from public.team_eval_criteria where id = $1`, [C1.id])).n === 1)
check('a player cannot rename the grid', (await as(P1, () => db.query(`update public.team_eval_criteria set label = 'hack' where group_id = $1`, [G]))).affectedRows === 0)
for (let i = 4; i < 12; i++) await fam(G2, `f_fam${i}`, `F${i}`)
await fam(G2, 'f_a', 'A'); await fam(G2, 'f_b', 'B'); await fam(G2, 'f_c', 'C'); await fam(G2, 'f_d', 'D')
check('12 families per group, the 13th is refused', (await fails(() => fam(G2, 'f_e', 'E')))?.includes('LIMIT'))
for (let i = 0; i < 60; i++) await crit(G2, 'f_a', `f_a.c${i}`, `C${i}`)
check('60 criteria per group, the 61st is refused', (await fails(() => crit(G2, 'f_a', 'f_a.c60', 'C60')))?.includes('LIMIT'))

// ──────────────────────────────────────────────────────── rounds
section('Rounds: who evaluates whom')
const round = (g, player, visible = false, extra = {}) => one(`insert into public.player_eval_rounds (group_id, player_id, visible_to_player, lane, created_by) values ($1, $2, $3, $4, $5) returning *`,
  [g, player, visible, extra.lane ?? 'ADC', extra.createdBy ?? null])
const R1 = await as(COACH, () => round(G, P1, false, { createdBy: MANAGER }))
check('the coach evaluates a starter; the author is the caller, whatever is sent', R1?.created_by === COACH && R1.visible_to_player === false, R1)
const R2 = await as(ASSIST, () => round(G, P1, true))
check('the assistant coach evaluates too (visible to the player)', R2?.created_by === ASSIST && R2.visible_to_player === true, R2)
check('a sub can be evaluated', !(await fails(() => as(MANAGER, () => round(G, P2)))))
check('the analyst, a player, an outsider cannot evaluate', !!(await fails(() => as(ANALYST, () => round(G, P1))))
  && !!(await fails(() => as(P2, () => round(G, P1)))) && !!(await fails(() => as(OUTSIDER, () => round(G, P1)))))
check('a player outside the group cannot be evaluated', (await fails(() => as(COACH, () => round(G, OUTSIDER))))?.includes('NOT_A_MEMBER'))
check('another group\'s owner cannot evaluate this group\'s players', !!(await fails(() => as(OWNER2, () => round(G, P1)))))
check('the group, the player, the author cannot change', !!(await fails(() => as(COACH, () => db.query(`update public.player_eval_rounds set player_id = $2 where id = $1`, [R1.id, P2]))))
  && !!(await fails(() => as(COACH, () => db.query(`update public.player_eval_rounds set created_by = $2 where id = $1`, [R1.id, ASSIST])))))

section('Scores: only the author writes')
const score = (r, criterion, s, note = null) => db.query(`insert into public.player_eval_scores (round_id, criterion, score, note) values ($1, $2, $3, $4)`, [r, criterion, s, note])
check('the author writes their scores', !(await fails(() => as(COACH, async () => { await score(R1.id, 'technical.mechanics', 4); await score(R1.id, 'communication.flow', 2, 'trop de bruit en vocal') }))))
check('another coach cannot write in someone else\'s round', !!(await fails(() => as(MANAGER, () => score(R1.id, 'tactical.tempo', 3)))))
check('a player cannot write a score, even in their own round', !!(await fails(() => as(P1, () => score(R2.id, 'tactical.tempo', 5)))))
check('a score of 0 or 6, a bad key, a note over 500 are refused', !!(await fails(() => as(COACH, () => score(R1.id, 'tactical.tempo', 6))))
  && !!(await fails(() => as(COACH, () => score(R1.id, 'tactical.vision', 0))))
  && !!(await fails(() => as(COACH, () => score(R1.id, 'Tempo', 3))))
  && !!(await fails(() => as(COACH, () => score(R1.id, 'tactical.lane', 3, 'x'.repeat(501))))))
check('the same criterion twice in a round is refused', !!(await fails(() => as(COACH, () => score(R1.id, 'technical.mechanics', 5)))))
await as(ASSIST, async () => { await score(R2.id, 'technical.mechanics', 3); await score(R2.id, 'communication.flow', 3) })
check('a score on an archived criterion stays readable (history)', (await as(COACH, () => all(`select 1 from public.player_eval_scores where criterion = 'technical.mechanics'`))).length === 2)
check('the author updates and deletes their scores', (await as(COACH, () => db.query(`update public.player_eval_scores set score = 5 where round_id = $1 and criterion = 'technical.mechanics'`, [R1.id]))).affectedRows === 1
  && (await as(COACH, () => db.query(`delete from public.player_eval_scores where round_id = $1 and criterion = 'communication.flow'`, [R1.id]))).affectedRows === 1)
check('another coach cannot change them', (await as(MANAGER, () => db.query(`update public.player_eval_scores set score = 1 where round_id = $1`, [R1.id]))).affectedRows === 0)

section('Visibility: the staff reads all, the player only their visible rounds')
check('the staff (analyst included) reads every round of the group', (await as(ANALYST, () => all(`select id from public.player_eval_rounds where player_id = $1`, [P1]))).length === 2
  && (await as(ANALYST, () => all(`select 1 from public.player_eval_scores`))).length === 3)
const myEvals = (u) => as(u, () => all(`select * from public.my_team_evaluations($1)`, [G]))
check('the player reads no table directly', (await as(P1, () => all(`select 1 from public.player_eval_rounds`))).length === 0
  && (await as(P1, () => all(`select 1 from public.player_eval_scores`))).length === 0)
const mine = await myEvals(P1)
check('my_team_evaluations: only their visible round and its scores', mine.length === 2 && mine.every((r) => r.round_id === R2.id), mine)
check('…without the author (signed « le staff »)', mine.length > 0 && !Object.keys(mine[0]).some((k) => /created_by|author/.test(k)) && !JSON.stringify(mine).includes(ASSIST), Object.keys(mine[0] ?? {}))
check('…with the scores and their note', mine.some((r) => r.criterion === 'communication.flow' && r.score === 3))
const RN = await as(COACH, () => one(`insert into public.player_eval_rounds (group_id, player_id, visible_to_player, note) values ($1, $2, true, 'Juste un mot') returning id`, [G, P1]))
const withNote = await myEvals(P1)
check('a visible round with only its note reaches the player (left join)', withNote.some((r) => r.round_id === RN.id && r.criterion === null && r.round_note === 'Juste un mot'), withNote.filter((r) => r.round_id === RN.id))
await db.query(`delete from public.player_eval_rounds where id = $1`, [RN.id])
check('my_team_evaluations of another group returns nothing', (await as(P1, () => all(`select * from public.my_team_evaluations($1)`, [G2]))).length === 0)
check('anon cannot call my_team_evaluations', !!(await fails(() => as(null, () => all(`select * from public.my_team_evaluations($1)`, [G]), 'anon'))))
check('another player reads nothing of P1', (await as(P2, () => all(`select 1 from public.player_eval_rounds where player_id = $1`, [P1]))).length === 0
  && (await as(P2, () => all(`select 1 from public.player_eval_scores`))).length === 0)
check('an outsider and another group read nothing', (await as(OUTSIDER, () => all(`select 1 from public.player_eval_rounds`))).length === 0
  && (await as(OWNER2, () => all(`select 1 from public.player_eval_scores`))).length === 0)
check('the player cannot make a round visible', (await as(P1, () => db.query(`update public.player_eval_rounds set visible_to_player = true where id = $1`, [R1.id]))).affectedRows === 0)
check('the assistant cannot change the coach\'s round visibility', (await as(ASSIST, () => db.query(`update public.player_eval_rounds set visible_to_player = true where id = $1`, [R1.id]))).affectedRows === 0)
check('the author shows it', (await as(COACH, () => db.query(`update public.player_eval_rounds set visible_to_player = true where id = $1`, [R1.id]))).affectedRows === 1
  && new Set((await myEvals(P1)).map((r) => r.round_id)).size === 2)
check('the roster\'s manager hides any round', (await as(MANAGER, () => db.query(`update public.player_eval_rounds set visible_to_player = false where id = $1`, [R2.id]))).affectedRows === 1
  && (await myEvals(P1)).every((r) => r.round_id !== R2.id))
const RL = await as(COACH, () => round(G, LEAVER, true))
await as(COACH, () => score(RL.id, 'technical.mechanics', 3))
check('a player reads their visible round while in the group', (await myEvals(LEAVER)).length === 1)
await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G, LEAVER])
check('…and nothing once they left it', (await myEvals(LEAVER)).length === 0)
check('the staff keeps the round of a player who left', (await as(COACH, () => all(`select 1 from public.player_eval_rounds where player_id = $1`, [LEAVER]))).length === 1)
check('the assistant cannot delete the coach\'s round; the author can', (await as(ASSIST, () => db.query(`delete from public.player_eval_rounds where id = $1`, [RL.id]))).affectedRows === 0
  && (await as(COACH, () => db.query(`delete from public.player_eval_rounds where id = $1`, [RL.id]))).affectedRows === 1
  && (await one(`select count(*)::int n from public.player_eval_scores where round_id = $1`, [RL.id])).n === 0)
check('a coach who lost the trials right cannot write in their own round any more', await (async () => {
  await db.query(`update public.group_members set roles = array['starter']::text[], role = 'player' where group_id = $1 and user_id = $2`, [G, COACH])
  const e = await fails(() => as(COACH, () => score(R1.id, 'tactical.tempo', 3)))
  await db.query(`update public.group_members set roles = array['coach']::text[], role = 'coach' where group_id = $1 and user_id = $2`, [G, COACH])
  return !!e
})())
check('anon reads nothing', !!(await fails(() => as(null, () => all(`select 1 from public.player_eval_rounds`), 'anon'))))

section('Cyber review 12/12 (TE-1, TE-2, TE-3, author-only fields)')
for (const t of ['team_eval_families', 'team_eval_criteria', 'player_eval_rounds', 'player_eval_scores']) {
  const p = await one(`select has_table_privilege('authenticated', $1, 'TRUNCATE') tr, has_table_privilege('authenticated', $1, 'REFERENCES') rf, has_table_privilege('authenticated', $1, 'TRIGGER') tg`, ['public.' + t])
  check(`TE-1: authenticated has no TRUNCATE / REFERENCES / TRIGGER on ${t}`, !p.tr && !p.rf && !p.tg, p)
}
check('TE-1: a signed-in outsider cannot truncate the scores', !!(await fails(() => as(OUTSIDER, () => db.exec('truncate public.player_eval_scores')))) && (await one(`select count(*)::int n from public.player_eval_scores`)).n > 0)
const probeMember = await fails(() => as(OUTSIDER, () => round(G, P1)))
const probeStranger = await fails(() => as(OUTSIDER, () => round(G, OWNER2)))
check('TE-2: without the right, the answer is FORBIDDEN whether the player is a member or not', probeMember?.includes('FORBIDDEN') && probeStranger?.includes('FORBIDDEN'), [probeMember, probeStranger])
const R3 = await as(COACH, () => round(G, P2))
await as(COACH, () => db.query(`insert into public.player_eval_scores (round_id, criterion, score) select $1, 'f_a.c' || i, 3 from generate_series(0, 79) i`, [R3.id]))
check('TE-3: 80 scores per round, the 81st is refused', (await fails(() => as(COACH, () => score(R3.id, 'f_b.extra', 3))))?.includes('LIMIT'))
await member(G2, P1, ['starter'])
await db.query(`insert into public.player_eval_rounds (group_id, player_id) select $1, $2 from generate_series(1, 2000)`, [G2, P1])
check('TE-3: 2 000 rounds per group, the next one is refused', (await fails(() => db.query(`insert into public.player_eval_rounds (group_id, player_id) values ($1, $2)`, [G2, P1])))?.includes('LIMIT'))
check("another roster manager cannot change the author's note or lane", (await fails(() => as(MANAGER, () => db.query(`update public.player_eval_rounds set note = 'x' where id = $1`, [R1.id]))))?.includes('AUTHOR_ONLY')
  && (await fails(() => as(MANAGER, () => db.query(`update public.player_eval_rounds set lane = 'MID' where id = $1`, [R1.id]))))?.includes('AUTHOR_ONLY'))
check('the author changes their note and lane', (await as(COACH, () => db.query(`update public.player_eval_rounds set note = 'Bon tempo', lane = 'MID' where id = $1`, [R1.id]))).affectedRows === 1)

section('DevAdmin guard (Cyber SL-2)')
const guarded = await one(`select count(distinct c.relname)::int n from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace ns on ns.oid = c.relnamespace
  where ns.nspname = 'public' and t.tgname = 'devadmin_guard' and c.relname in ('team_eval_families', 'team_eval_criteria', 'player_eval_rounds', 'player_eval_scores')`)
check('the DevAdmin statement guard is on the four tables', guarded.n === 4, guarded)

section('Realtime and rollback')
const pub = await one(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('team_eval_families', 'team_eval_criteria', 'player_eval_rounds', 'player_eval_scores')`)
check('the four tables are in the Realtime publication (when it exists)', pub === undefined || pub.n === 4 || (await one(`select count(*)::int n from pg_publication where pubname = 'supabase_realtime'`)).n === 0, pub)
err = await fails(() => db.exec(RB))
check('the rollback applies', err === null, err)
check('…and removes the four tables', (await one(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name in ('team_eval_families', 'team_eval_criteria', 'player_eval_rounds', 'player_eval_scores')`)).n === 0)
err = await fails(() => db.exec(MIG))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} PASS, ${failures} FAIL`)
process.exit(failures ? 1 : 0)
