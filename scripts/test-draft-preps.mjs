#!/usr/bin/env node
/**
 * Check of the migration of lot 11 of the Drafter Ascend (20261217000000_draft_preps.sql), on a throw-away Postgres
 * (PGlite 0.3.16) rebuilt from every migration before it. Never connects to production.
 *   validators (order of the steps, repeats, switch towards a missing plan, sizes), both sides in simulation,
 *   RLS of draft_preps and draft_prep_suggestions, the guard trigger and its cap, keep_prep_suggestion, the one-time copy
 *   of team_drafts, Realtime, the rollback.
 * Usage: node scripts/test-draft-preps.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const FILE = '20261217000000_draft_preps.sql'
const MIG = forPglite(readFileSync(join(migDir, FILE), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261217000000_rollback.sql'), 'utf-8')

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

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const COACH = id(1), PLAYER = id(2), PLAYER2 = id(3), OUTSIDER = id(5), OTHER_OWNER = id(6)
for (const u of [COACH, PLAYER, PLAYER2, OUTSIDER, OTHER_OWNER]) await db.query('insert into auth.users (id, email_confirmed_at) values ($1, now())', [u])
const G = id(100), G2 = id(101)
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Ascend Test', $2), ($3, 'Autre Equipe', $4)`, [G, COACH, G2, OTHER_OWNER])
const member = (g, u, roles) => db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, u, roles])
await member(G, COACH, ['coach']); await member(G, PLAYER, ['starter']); await member(G, PLAYER2, ['sub']); await member(G2, OTHER_OWNER, ['coach'])

// ──────────────────────────────────────────────────────── the old drafts, written before the migration
const SCOUT = (await one(`insert into public.team_scouting (group_id, name, created_by) values ($1, '  Karmine   Academy ', $2) returning id`, [G, COACH])).id
const OLD1 = (await one(`insert into public.team_drafts (group_id, name, vs_scouting_id, blue_picks, blue_bans, red_picks, red_bans, my_team_side, notes, created_by)
  values ($1, 'Vieille draft', $2, '["Ahri", ["Orianna", "Syndra"], "", "Ahri", "Bad key!"]', '["Zed"]', '["Renekton"]', '["Zed", "Kalista"]', 'red', 'note', $3) returning id`, [G, SCOUT, COACH])).id
const OLD2 = (await one(`insert into public.team_drafts (group_id, name, created_by) values ($1, 'Vide', $2) returning id`, [G, COACH])).id

section('Migration')
const applied = await fails(() => db.exec(MIG))
check('the migration applies', applied === null, applied)
check('it applies twice (re-runnable, no second copy)', (await fails(() => db.exec(MIG))) === null && (await one(`select count(*)::int n from public.draft_preps`)).n === 2)

section('One-time copy of team_drafts')
const c1 = await one(`select * from public.draft_preps where legacy_draft_id = $1`, [OLD1])
const s1 = c1?.scenarios?.[0]
check('the old drafts arrive inactive', c1?.active === false && (await one(`select bool_or(active) b from public.draft_preps`)).b === false, c1)
check('the opponent is taken from the scouting card (key and name)', c1.opponent_key === 'karmine academy' && c1.opponent_name === 'Karmine   Academy', c1)
check('one free plan, on the old side', c1.scenarios.length === 1 && s1.mode === 'free' && s1.side === 'red', s1)
check('our picks = the red picks', JSON.stringify(s1.our_picks) === JSON.stringify([{ champion: 'Renekton' }, null, null, null, null]), s1.our_picks)
check('first option kept, empty slot, repeat and bad key dropped', JSON.stringify(s1.their_picks) === JSON.stringify([{ champion: 'Ahri' }, { champion: 'Orianna' }, null, null, null]), s1.their_picks)
check('a champion already in our bans is dropped from theirs', JSON.stringify(s1.our_bans) === JSON.stringify(['Zed', 'Kalista', null, null, null]) && JSON.stringify(s1.their_bans) === JSON.stringify([null, null, null, null, null]), s1)
check('an empty old draft is copied too', (await one(`select scenarios from public.draft_preps where legacy_draft_id = $1`, [OLD2])).scenarios[0].our_picks.length === 5)

// ──────────────────────────────────────────────────────── validators
section('Validators')
const KINDS = ['ban', 'ban', 'ban', 'ban', 'ban', 'ban', 'pick', 'pick', 'pick', 'pick', 'pick', 'pick', 'ban', 'ban', 'ban', 'ban', 'pick', 'pick', 'pick', 'pick']
const SIDES = ['blue', 'red', 'blue', 'red', 'blue', 'red', 'blue', 'red', 'red', 'blue', 'blue', 'red', 'red', 'blue', 'red', 'blue', 'red', 'blue', 'blue', 'red']
const actions = (side, champs = {}) => KINDS.map((kind, step) => ({ step, kind, team: SIDES[step] === (side === 'red' ? 'red' : 'blue') ? 'us' : 'them', champion: champs[step] ?? null }))
const sim = (id, side = 'blue', champs = {}) => ({ id, name: `Plan ${id}`, side, mode: 'simulation', actions: actions(side, champs) })
const free = (id, extra = {}) => ({ id, name: `Plan ${id}`, side: 'any', mode: 'free', our_picks: [], their_picks: [], our_bans: [], their_bans: [], ...extra })
const valid = async (scen) => (await one(`select private.is_prep_scenario($1::jsonb) v`, [JSON.stringify(scen)])).v
const validAll = async (scens, sw = null, threats = []) => (await one(
  `select private.is_prep_scenarios($1::jsonb) and private.is_prep_switch($2::jsonb, $1::jsonb) and private.is_prep_threats($3::jsonb) v`,
  [JSON.stringify(scens), sw === null ? null : JSON.stringify(sw), JSON.stringify(threats)])).v

check('a simulation plan on the blue side is valid', await valid(sim('A', 'blue', { 0: 'Zed', 6: 'Orianna', 7: 'Azir' })))
check('a simulation plan on the red side is valid (team us on the red steps)', await valid(sim('A', 'red', { 1: 'Zed', 7: 'Orianna' })))
check('side any uses blue as the reference', await valid(sim('A', 'any')) && !(await valid({ ...sim('A', 'red'), side: 'any' })))
check('a red plan with the blue mapping is refused', !(await valid({ ...sim('A', 'blue'), side: 'red' })))
const swapped = sim('A'); [swapped.actions[0], swapped.actions[6]] = [{ ...swapped.actions[6], step: 0 }, { ...swapped.actions[0], step: 6 }]
check('steps out of order are refused', !(await valid(swapped)))
const renum = sim('A'); renum.actions[3].step = 4
check('a wrong step number is refused', !(await valid(renum)))
check('19 steps are refused', !(await valid({ ...sim('A'), actions: actions('blue').slice(0, 19) })))
check('a champion twice in a simulation plan is refused', !(await valid(sim('A', 'blue', { 0: 'Zed', 6: 'Zed' }))))
check('a champion twice in a free plan is refused', !(await valid(free('F', { our_picks: [{ champion: 'Ahri' }], their_bans: ['Ahri'] }))))
check('a free plan with null slots and lanes is valid', await valid(free('F', { our_picks: [null, { champion: 'Ahri', lane: 'MID' }], our_bans: ['Zed', null] })))
check('6 picks in a free plan are refused', !(await valid(free('F', { our_picks: ['A', 'B', 'C', 'D', 'E', 'F'].map((c) => ({ champion: c })) }))))
check('a bad lane is refused', !(await valid(free('F', { our_picks: [{ champion: 'Ahri', lane: 'BOT' }] }))))
check('a key that is not Data Dragon is refused', !(await valid(free('F', { our_bans: ["Kai'Sa"] }))) && !(await valid(sim('A', 'blue', { 0: 'x'.repeat(33) }))))
check('a simulation plan with free lists is refused', !(await valid({ ...sim('A'), our_picks: [] })))
check('an unknown key in a plan is refused', !(await valid({ ...sim('A'), extra: 1 })))
check('a name over 60 characters is refused', !(await valid({ ...sim('A'), name: 'x'.repeat(61) })) && await valid({ ...sim('A'), name: 'x'.repeat(60) }))
check('a note over 200 characters is refused', !(await valid({ ...sim('A'), note: 'x'.repeat(201) })))
check('8 plans pass, 9 are refused', await validAll([...'ABCDEFGH'].map((c) => free(c))) && !(await validAll([...'ABCDEFGHI'].map((c) => free(c)))))
check('two plans with the same id are refused', !(await validAll([free('A'), free('A')])))
const SW = { at: { team: 'them', kind: 'pick', index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'A' }, { champion: 'Viego', scenario_id: 'B' }], otherwise: 'C' }
check('a switch towards plans of the preparation is valid', await validAll([free('A'), free('B'), free('C')], SW))
check('a switch towards a missing plan is refused', !(await validAll([free('A'), free('B')], SW)) && !(await validAll([free('A'), free('C')], SW)))
check('a switch index of 6 or on our side is refused', !(await validAll([free('A'), free('B'), free('C')], { ...SW, at: { team: 'them', kind: 'pick', index: 6 } }))
  && !(await validAll([free('A'), free('B'), free('C')], { ...SW, at: { team: 'us', kind: 'pick', index: 2 } })))
check('a switch with the same champion twice is refused', !(await validAll([free('A'), free('B'), free('C')], { ...SW, cases: [SW.cases[0], { champion: 'Azir', scenario_id: 'B' }] })))
const T = (c, extra = {}) => ({ champion: c, priority: 1, ...extra })
check('10 threats pass, 11 are refused', await validAll([], null, [...'ABCDEFGHIJ'].map((c) => T(`Ch${c}`))) && !(await validAll([], null, [...'ABCDEFGHIJK'].map((c) => T(`Ch${c}`)))))
check('a threat twice is refused', !(await validAll([], null, [T('Azir'), T('Azir', { priority: 2 })])))
check('a threat with a priority of 4 or a long note is refused', !(await validAll([], null, [T('Azir', { priority: 4 })])) && !(await validAll([], null, [T('Azir', { note: 'x'.repeat(201) })])))

// ──────────────────────────────────────────────────────── RLS of draft_preps
section('draft_preps: members read, the staff writes')
const prepIns = (g, name, extra = {}) => one(
  `insert into public.draft_preps (group_id, name, opponent_key, opponent_name, scenarios, threats, switch) values ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb) returning *`,
  [g, name, extra.key ?? 'karmine academy', extra.name ?? 'Karmine Academy', JSON.stringify(extra.scenarios ?? [sim('A', 'blue', { 0: 'Zed' }), free('B'), free('C')]), JSON.stringify(extra.threats ?? [T('Azir')]), extra.switch === undefined ? JSON.stringify(SW) : extra.switch])
const P = await as(COACH, () => prepIns(G, 'Karmine'))
check('the coach writes a preparation (3 plans, switch, threats)', P?.id && P.active === true && P.updated_by === COACH, P)
const QUICK = await as(COACH, () => one(`insert into public.draft_preps (group_id, name, opponent_name, opponent_key, threats) values ($1, 'Vite fait', 'Les Voisins', 'les voisins', '[{"champion":"Azir","priority":1}]'::jsonb) returning id, scenarios, event_id`, [G]))
check('a quick preparation (free opponent name and threats, no plan, no event, no scouting) is valid', !!QUICK?.id && QUICK.scenarios.length === 0 && QUICK.event_id === null, QUICK)
const EV = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by) values ($1, 'scrim', 'E', now() + interval '1 day', now() + interval '1 day 2 hours', $2) returning id`, [G, COACH])).id
const EV2 = (await one(`insert into public.calendar_events (group_id, kind, title, starts_at, ends_at, created_by) values ($1, 'scrim', 'E', now() + interval '1 day', now() + interval '1 day 2 hours', $2) returning id`, [G2, OTHER_OWNER])).id
check('L11-2: an event of the group is accepted', !!(await as(COACH, () => one(`update public.draft_preps set event_id = $2 where id = $1 returning id`, [P.id, EV]))))
check('L11-2: an event of another group is refused', /PREP_BAD_EVENT/.test(await as(COACH, () => fails(() => db.query(`update public.draft_preps set event_id = $2 where id = $1`, [P.id, EV2]))) ?? ''))
check('L11-1: the client cannot set legacy_draft_id or created_at', !!(await as(COACH, () => fails(() => db.query(`update public.draft_preps set legacy_draft_id = $2 where id = $1`, [P.id, OLD1]))))
  && !!(await as(COACH, () => fails(() => db.query(`insert into public.draft_preps (group_id, name, created_at) values ($1, 'x', now() - interval '1 year')`, [G])))))
check('L11-3: no truncate for authenticated', !!(await as(COACH, () => fails(() => db.query('truncate public.draft_prep_suggestions')))))
check('the server stamps updated_by (the client cannot write it)', (await as(COACH, () => one(`update public.draft_preps set note = 'n' where id = $1 returning updated_by`, [P.id]))).updated_by === COACH
  && !!(await as(COACH, () => fails(() => db.query(`update public.draft_preps set updated_by = $2 where id = $1`, [P.id, PLAYER])))))
check('a player reads it', (await as(PLAYER, () => all(`select id from public.draft_preps where id = $1`, [P.id]))).length === 1)
check('an outsider and the other group read nothing', (await as(OUTSIDER, () => all(`select id from public.draft_preps`))).length === 0
  && (await as(OTHER_OWNER, () => all(`select id from public.draft_preps where group_id = $1`, [G]))).length === 0)
check('a player cannot insert', !!(await as(PLAYER, () => fails(() => prepIns(G, 'X')))))
await as(PLAYER, () => db.query(`update public.draft_preps set name = 'Hack', active = false where id = $1`, [P.id]))
await as(PLAYER, () => db.query(`delete from public.draft_preps where id = $1`, [P.id]))
const afterPlayer = await one(`select name, active from public.draft_preps where id = $1`, [P.id])
check('a player can neither update nor delete', afterPlayer?.name === 'Karmine' && afterPlayer.active === true, afterPlayer)
check('the other group\'s coach cannot write into ours', !!(await as(OTHER_OWNER, () => fails(() => prepIns(G, 'X')))))
check('a 9th plan is refused by the check', !!(await as(COACH, () => fails(() => db.query(`update public.draft_preps set scenarios = $2::jsonb, switch = null where id = $1`, [P.id, JSON.stringify([...'ABCDEFGHI'].map((c) => free(c)))])))))
check('a switch towards a removed plan is refused', !!(await as(COACH, () => fails(() => db.query(`update public.draft_preps set scenarios = $2::jsonb where id = $1`, [P.id, JSON.stringify([free('A'), free('B')])])))))

// ──────────────────────────────────────────────────────── suggestions
section('draft_prep_suggestions')
const sugg = (g, prep, kind, payload, by) => one(
  `insert into public.draft_prep_suggestions (group_id, prep_id, kind, payload${by ? ', created_by' : ''}) values ($1, $2, $3, $4::jsonb${by ? ', $5' : ''}) returning *`,
  by ? [g, prep, kind, JSON.stringify(payload), by] : [g, prep, kind, JSON.stringify(payload)])
const S1 = await as(PLAYER, () => sugg(G, P.id, 'pick', { scenario_id: 'A', step: 9, champion: 'Jinx' }))
check('a player proposes a pick in their group (created_by = them)', S1?.created_by === PLAYER, S1)
const P2 = await as(OTHER_OWNER, () => prepIns(G2, 'Leur prep'))
check('a player cannot propose in another group', !!(await as(PLAYER, () => fails(() => sugg(G2, P2.id, 'threat', T('Zed'))))))
check('a player cannot aim our group at another group\'s preparation', !!(await as(PLAYER, () => fails(() => sugg(G, P2.id, 'threat', T('Zed'))))))
check('a player cannot write as someone else', !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'threat', T('Zed'), PLAYER2)))))
check('an outsider cannot propose', !!(await as(OUTSIDER, () => fails(() => sugg(G, P.id, 'threat', T('Zed'))))))
check('a pick in a missing plan is refused', !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'pick', { scenario_id: 'Z', step: 1, champion: 'Jinx' })))))
check('a step of 20, or a free slot on a simulation plan, is refused', !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'pick', { scenario_id: 'A', step: 20, champion: 'Jinx' }))))
  && !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'pick', { scenario_id: 'A', list: 'our_picks', index: 0, champion: 'Jinx' })))))
check('a threat already in the row is refused', !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'threat', T('Azir'))))))
check('a plan whose id is taken is refused', !!(await as(PLAYER, () => fails(() => sugg(G, P.id, 'scenario', { scenario: free('B') })))))
const S2 = await as(PLAYER, () => sugg(G, P.id, 'pick', { scenario_id: 'B', list: 'our_picks', index: 2, champion: 'Ahri' }))
const S3 = await as(PLAYER, () => sugg(G, P.id, 'threat', T('Viego', { role: 'JUNGLE' })))
const S4 = await as(PLAYER2, () => sugg(G, P.id, 'scenario', { scenario: { ...sim('D', 'blue', { 6: 'Jinx' }), name: 'Plan D' } }))
check('a free pick, a threat and a whole plan can be proposed', !!(S2?.id && S3?.id && S4?.id))
check('a player reads the group\'s suggestions', (await as(PLAYER2, () => all(`select id from public.draft_prep_suggestions where prep_id = $1`, [P.id]))).length === 4)
check('the other group reads none', (await as(OTHER_OWNER, () => all(`select id from public.draft_prep_suggestions where group_id = $1`, [G]))).length === 0)
check('nobody updates a suggestion', !!(await as(PLAYER, () => fails(() => db.query(`update public.draft_prep_suggestions set payload = '{}' where id = $1`, [S1.id])))))
await as(PLAYER2, () => db.query(`delete from public.draft_prep_suggestions where id = $1`, [S1.id]))
check('a player cannot delete someone else\'s suggestion', !!(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S1.id])))
check('a player cannot keep a suggestion (theirs or someone else\'s)', /PREP_FORBIDDEN/.test(await as(PLAYER, () => fails(() => one(`select * from public.keep_prep_suggestion($1)`, [S1.id]))) ?? '')
  && /PREP_FORBIDDEN/.test(await as(PLAYER2, () => fails(() => one(`select * from public.keep_prep_suggestion($1)`, [S1.id]))) ?? ''))
check('after a refused keep, the suggestion and the preparation are unchanged', !!(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S1.id]))
  && (await one(`select scenarios -> 0 -> 'actions' -> 9 ->> 'champion' c from public.draft_preps where id = $1`, [P.id])).c === null)
check('the other group\'s coach cannot keep ours', !!(await as(OTHER_OWNER, () => fails(() => one(`select * from public.keep_prep_suggestion($1)`, [S1.id])))))

section('keep_prep_suggestion (staff)')
const k1 = await as(COACH, () => one(`select * from public.keep_prep_suggestion($1)`, [S1.id]))
check('the coach keeps a simulation pick: the step is filled', k1?.scenarios?.[0]?.actions?.[9]?.champion === 'Jinx', k1?.scenarios?.[0]?.actions?.[9])
check('the kept suggestion is gone', !(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S1.id])))
const k2 = await as(COACH, () => one(`select * from public.keep_prep_suggestion($1)`, [S2.id]))
check('a free pick lands in its slot (padded with empty slots)', JSON.stringify(k2.scenarios[1].our_picks) === JSON.stringify([null, null, { champion: 'Ahri' }]), k2.scenarios[1])
const k3 = await as(COACH, () => one(`select * from public.keep_prep_suggestion($1)`, [S3.id]))
check('a threat joins the row', k3.threats.map((t) => t.champion).join() === 'Azir,Viego', k3.threats)
const k4 = await as(COACH, () => one(`select * from public.keep_prep_suggestion($1)`, [S4.id]))
check('a whole plan joins the tabs', k4.scenarios.length === 4 && k4.scenarios[3].name === 'Plan D')
const S5 = await as(PLAYER, () => sugg(G, P.id, 'pick', { scenario_id: 'A', step: 10, champion: 'Zed' }))
check('a kept pick that repeats a champion of the plan is refused and nothing moves', !!(await as(COACH, () => fails(() => one(`select * from public.keep_prep_suggestion($1)`, [S5.id]))))
  && !!(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S5.id])))
await as(COACH, () => db.query(`delete from public.draft_prep_suggestions where id = $1`, [S5.id]))
check('the staff refuses (deletes) a player\'s suggestion', !(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S5.id])))
const S6 = await as(PLAYER, () => sugg(G, P.id, 'threat', T('Ahri')))
await as(PLAYER, () => db.query(`delete from public.draft_prep_suggestions where id = $1`, [S6.id]))
check('the author withdraws their own suggestion', !(await one(`select 1 x from public.draft_prep_suggestions where id = $1`, [S6.id])))

section('Cap of 10 open suggestions per player and per group')
const champs = ['Aatrox', 'Ahri', 'Akali', 'Akshan', 'Alistar', 'Amumu', 'Anivia', 'Annie', 'Aphelios', 'Ashe', 'Brand']
let made = 0
for (const c of champs.slice(0, 10)) if (await as(PLAYER, () => sugg(G, P.id, 'threat', T(c))).catch(() => null)) made++
check('10 suggestions go through', made === 10, made)
const eleventh = await as(PLAYER, () => fails(() => sugg(G, P.id, 'threat', T('Brand'))))
check('the 11th is refused (PREP_SUGGESTION_LIMIT)', /PREP_SUGGESTION_LIMIT/.test(eleventh ?? ''), eleventh)
check('another player still proposes', !!(await as(PLAYER2, () => sugg(G, P.id, 'threat', T('Brand')))))
const drop = await one(`select id from public.draft_prep_suggestions where created_by = $1 limit 1`, [PLAYER])
await as(COACH, () => db.query(`delete from public.draft_prep_suggestions where id = $1`, [drop.id]))
check('once one is refused, the player proposes again', !!(await as(PLAYER, () => sugg(G, P.id, 'threat', T('Kalista')))))

section('Cascade, Realtime')
await as(COACH, () => db.query(`delete from public.draft_preps where id = $1`, [P.id]))
check('deleting a preparation removes its suggestions', (await one(`select count(*)::int n from public.draft_prep_suggestions where prep_id = $1`, [P.id])).n === 0)
const pub = await one(`select count(*)::int n from pg_publication where pubname = 'supabase_realtime'`)
const pubT = await all(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('draft_preps', 'draft_prep_suggestions')`)
check('both tables are in supabase_realtime (when the publication exists)', pub.n === 0 || pubT.length === 2, pubT)
check('anon reads nothing', !!(await as(null, () => fails(() => all(`select * from public.draft_preps`)), 'anon')) || (await as(null, () => all(`select * from public.draft_preps`), 'anon')).length === 0)

section('Rollback')
const rolled = await fails(() => db.exec(RB))
check('the rollback runs', rolled === null, rolled)
const left = await one(`select to_regclass('public.draft_preps') a, to_regclass('public.draft_prep_suggestions') b, to_regprocedure('public.keep_prep_suggestion(uuid)') c, to_regprocedure('private.is_prep_scenario(jsonb)') d`)
check('tables, RPC and validators are gone', !left.a && !left.b && !left.c && !left.d, left)
check('team_drafts is untouched', (await one(`select count(*)::int n from public.team_drafts`)).n === 2)
check('the rollback can run twice', (await fails(() => db.exec(RB))) === null)
check('the migration applies again after the rollback', (await fails(() => db.exec(MIG))) === null && (await one(`select count(*)::int n from public.draft_preps where active = false`)).n === 2)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
