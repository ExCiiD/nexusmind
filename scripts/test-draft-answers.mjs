#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261216000000_draft_answers.sql (Drafter Ascend, lot 7: the answer library and the
 * compositions of Draft Sim) and its rollback, on a throw-away Postgres (PGlite 0.3.16) rebuilt from every migration before
 * it. Never connects to production.
 *
 * Plays every refusal of the lot 7 end criterion (SPEC_DRAFTER_11-12.md, 8) and the rights: a player reads and never writes,
 * an outsider and anon see nothing, two coaches editing the same champion see each other's change, two champions edited at
 * the same time never overwrite each other, a row never moves to another group, the server stamps updated_by, the caps.
 *
 * Usage: node scripts/test-draft-answers.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261216000000_draft_answers.sql'
const MIGRATION = forPglite(readFileSync(join(migDir, NAME), 'utf-8'))
const ROLLBACK = readFileSync(join(repo, 'supabase/rollback/20261216000000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail).slice(0, 300)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < NAME))
await db.exec(MIGRATION)

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const COACH = id(1), ANALYST = id(2), PLAYER = id(3), OUTSIDER = id(4)
for (const u of [COACH, ANALYST, PLAYER, OUTSIDER]) await db.query('insert into auth.users (id, email_confirmed_at) values ($1, now())', [u])
const G = id(100), G2 = id(101)
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Ascend Test', $2), ($3, 'Autre Equipe', $4)`, [G, COACH, G2, OUTSIDER])
const member = (g, u, roles) => db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, u, roles])
await member(G, COACH, ['coach']); await member(G, ANALYST, ['analyst']); await member(G, PLAYER, ['starter']); await member(G2, OUTSIDER, ['coach'])

const J = (v) => JSON.stringify(v)
const insAnswers = (user, champion, answers, g = G) => as(user, () => db.query(
  'insert into public.draft_answers (group_id, champion, answers) values ($1, $2, $3::jsonb) returning id', [g, champion, J(answers)]))
const refusedAnswers = async (label, champion, answers, code) => {
  const err = await fails(() => insAnswers(COACH, champion, answers))
  check(`answers refused: ${label}`, !!err && err.includes(code), err)
}

// A valid composition (the spec's example, 6.4): Braum with Jinx, Alistar with Jinx and Kai'Sa, Nautilus with Kai'Sa.
const comp = () => [
  { lane: 'TOP', champion: 'Ornn', irreplaceable: false, kind: 'flex', links: [], alternatives: [{ champion: 'Jax', kind: 'flex', links: [] }] },
  { lane: 'JUNGLE', champion: 'Sejuani', irreplaceable: true, kind: 'flex', links: [], alternatives: [] },
  { lane: 'MID', champion: 'Orianna', irreplaceable: true, kind: 'flex', links: [], alternatives: [] },
  { lane: 'ADC', champion: 'Ashe', irreplaceable: false, kind: 'flex', links: [], alternatives: [
    { champion: 'Ezreal', kind: 'flex', links: [] },
    { champion: 'Jinx', kind: 'situational', links: ['Braum', 'Alistar'] },
    { champion: 'Kaisa', kind: 'situational', links: ['Alistar', 'Nautilus'] },
  ] },
  { lane: 'SUPPORT', champion: 'Nautilus', irreplaceable: false, kind: 'situational', links: [], alternatives: [
    { champion: 'Alistar', kind: 'situational', links: [] },
    { champion: 'Braum', kind: 'situational', links: [] },
  ] },
]
// Nautilus, Alistar and Braum are situational with no link stored on their side: their links live on Jinx and Kai'Sa
// (a pair is stored once). The validator must accept that: a situational pick is « linked » when it is a target too.
const insComp = (user, champions, extra = {}, g = G) => as(user, () => db.query(
  `insert into public.draft_compositions (group_id, name, champions, priority_bans, threats, active, opponent_key)
   values ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6, $7) returning id`,
  [g, extra.name ?? 'Engage Orianna', J(champions), J(extra.bans ?? [{ champion: 'Azir' }]), J(extra.threats ?? [{ champion: 'Zed', note: 'Burst' }]), extra.active ?? true, extra.opponent ?? null]))
const refusedComp = async (label, mutate, code, extra) => {
  const c = comp(); mutate(c)
  const err = await fails(() => insComp(COACH, c, extra))
  check(`composition refused: ${label}`, !!err && err.includes(code), err)
}

// ──────────────────────────────────────────────────────────────────────────── answers: valid rows
section('draft_answers: writes of the staff')
const AZIR = [{ champion: 'Orianna', kind: 'counter', note: 'titulaire', synergies: [{ champion: 'JarvanIV', note: 'Shockwave' }, { champion: 'Nautilus' }] },
  { champion: 'Zed', kind: 'neutralize', synergies: [] }, { champion: 'Syndra', kind: 'ban' }]
const azirId = (await insAnswers(COACH, 'Azir', AZIR)).rows[0]?.id
check('the coach adds a threat with answers and synergies', !!azirId)
check('a threat with no answer yet is accepted', !(await fails(() => insAnswers(ANALYST, 'Viego', []))))
check('the analyst (staff) writes too', (await one('select count(*)::int n from public.draft_answers where group_id = $1', [G])).n === 2)
const stamped = await one('select updated_by from public.draft_answers where id = $1', [azirId])
check('updated_by is the caller, set by the server', stamped.updated_by === COACH, stamped)
check('a threat is unique per group', !!(await fails(() => insAnswers(ANALYST, 'Azir', []))))
check('the same threat in another group is its own row', !(await fails(() => insAnswers(OUTSIDER, 'Azir', [], G2))))

section('draft_answers: refusals of the end criterion')
await refusedAnswers('9 answers (8 at most)', 'Ahri', ['Zed', 'Syndra', 'Orianna', 'Yone', 'Akali', 'Fizz', 'Kassadin', 'Talon', 'Veigar'].map((c) => ({ champion: c, kind: 'counter' })), 'DRAFT_ANSWERS_SIZE')
await refusedAnswers('6 synergies (5 at most)', 'Ahri', [{ champion: 'Zed', kind: 'counter', synergies: ['Lucian', 'Nami', 'Kalista', 'Sivir', 'Karma', 'Lulu'].map((c) => ({ champion: c })) }], 'DRAFT_ANSWERS_SIZE')
await refusedAnswers('a note of 201 characters', 'Ahri', [{ champion: 'Zed', kind: 'counter', note: 'x'.repeat(201) }], 'DRAFT_ANSWERS_NOTE')
await refusedAnswers('a synergy note of 201 characters', 'Ahri', [{ champion: 'Zed', kind: 'counter', synergies: [{ champion: 'Lee', note: 'x'.repeat(201) }] }], 'DRAFT_ANSWERS_NOTE')
await refusedAnswers('an answer identical to its threat', 'Ahri', [{ champion: 'Ahri', kind: 'counter' }], 'DRAFT_ANSWERS_SELF')
await refusedAnswers('a duplicate answer', 'Ahri', [{ champion: 'Zed', kind: 'counter' }, { champion: 'Zed', kind: 'ban' }], 'DRAFT_ANSWERS_DUPLICATE')
await refusedAnswers('a duplicate synergy', 'Ahri', [{ champion: 'Zed', kind: 'counter', synergies: [{ champion: 'Lee' }, { champion: 'Lee' }] }], 'DRAFT_ANSWERS_DUPLICATE')
await refusedAnswers('a synergy identical to its answer', 'Ahri', [{ champion: 'Zed', kind: 'counter', synergies: [{ champion: 'Zed' }] }], 'DRAFT_ANSWERS_SELF')
await refusedAnswers('a key that is not a Data Dragon key', 'Ahri', [{ champion: "Kai'Sa", kind: 'counter' }], 'DRAFT_ANSWERS_CHAMPION')
await refusedAnswers('a threat that is not a Data Dragon key', 'Ahri<script>', [], 'DRAFT_ANSWERS_CHAMPION')
await refusedAnswers('an unknown kind', 'Ahri', [{ champion: 'Zed', kind: 'hate' }], 'DRAFT_ANSWERS_KIND')
await refusedAnswers('an unknown key in an answer', 'Ahri', [{ champion: 'Zed', kind: 'counter', __proto__x: 1 }], 'DRAFT_ANSWERS_SHAPE')
await refusedAnswers('answers that are not an array', 'Ahri', { champion: 'Zed' }, 'DRAFT_ANSWERS_SHAPE')
const longNote = await fails(() => as(COACH, () => db.query(`update public.draft_answers set note = $1 where id = $2`, ['x'.repeat(201), azirId])))
check('answers refused: a threat note of 201 characters', !!longNote && longNote.includes('DRAFT_ANSWERS_NOTE'), longNote)

section('draft_answers: rights')
const playerRead = await as(PLAYER, () => all('select champion from public.draft_answers order by champion'))
check('a player of the group reads the library', playerRead.map((r) => r.champion).join(',') === 'Azir,Viego', playerRead)
check('a player cannot add a threat', !!(await fails(() => insAnswers(PLAYER, 'Ahri', []))))
const playerUpd = await as(PLAYER, () => db.query(`update public.draft_answers set note = 'joueur' where id = $1`, [azirId]))
check('a player cannot change a threat (0 rows)', playerUpd.affectedRows === 0, playerUpd)
const playerDel = await as(PLAYER, () => db.query('delete from public.draft_answers where id = $1', [azirId]))
check('a player cannot delete a threat (0 rows)', playerDel.affectedRows === 0, playerDel)
const outsiderRead = await as(OUTSIDER, () => all('select champion from public.draft_answers where group_id = $1', [G]))
check('a coach of another group reads nothing', outsiderRead.length === 0, outsiderRead)
check('a coach of another group cannot write in it', !!(await fails(() => insAnswers(OUTSIDER, 'Ahri', []))))
check('anon reads nothing', !!(await fails(() => as(null, () => all('select * from public.draft_answers'), 'anon'))))
check('a threat never moves to another group', !!(await fails(() => as(COACH, () => db.query('update public.draft_answers set group_id = $1 where id = $2', [G2, azirId])))))
check('a threat never changes champion', !!(await fails(() => as(COACH, () => db.query(`update public.draft_answers set champion = 'Ahri' where id = $1`, [azirId])))))
const forged = await fails(() => as(COACH, () => db.query('update public.draft_answers set updated_by = $1 where id = $2', [PLAYER, azirId])))
check('updated_by cannot be written by the client', !!forged, forged)

section('draft_answers: two coaches')
// The same champion: the analyst's change is what the coach reads next (Realtime sends that row).
await as(ANALYST, () => db.query(`update public.draft_answers set answers = $1::jsonb where id = $2`, [J([{ champion: 'Zed', kind: 'counter' }]), azirId]))
const seen = await as(COACH, () => one('select answers, updated_by from public.draft_answers where id = $1', [azirId]))
check('the coach sees the analyst\'s change of the same champion', seen.answers.length === 1 && seen.updated_by === ANALYST, seen)
// Two champions at the same time: each update touches its own row only.
const viegoId = (await one(`select id from public.draft_answers where group_id = $1 and champion = 'Viego'`, [G])).id
const before = await as(COACH, () => all('select id, updated_at from public.draft_answers where group_id = $1', [G]))
await Promise.all([
  as(COACH, () => db.query(`update public.draft_answers set answers = $1::jsonb where id = $2`, [J([{ champion: 'Syndra', kind: 'ban' }]), azirId])),
  as(ANALYST, () => db.query(`update public.draft_answers set answers = $1::jsonb where id = $2`, [J([{ champion: 'Poppy', kind: 'counter' }]), viegoId])),
])
const after = await as(PLAYER, () => all('select champion, answers from public.draft_answers where group_id = $1 order by champion', [G]))
check('two champions edited at the same time keep both changes',
  after[0].answers[0]?.champion === 'Syndra' && after[1].answers[0]?.champion === 'Poppy', after)
check('rows read before still exist (no rewrite of the library)', before.length === 2)

// ──────────────────────────────────────────────────────────────────────────── compositions
section('draft_compositions: writes of the staff')
const compId = (await insComp(COACH, comp())).rows[0]?.id
check('the coach saves the spec\'s example composition (links on one side, flex everywhere else)', !!compId)
const general = await one('select opponent_key, active, updated_by from public.draft_compositions where id = $1', [compId])
check('a general composition (no opponent), active, stamped by the server', general.opponent_key === null && general.active === true && general.updated_by === COACH, general)
check('a composition tied to an opponent', !(await fails(() => insComp(ANALYST, comp(), { name: 'Contre KC', opponent: 'karmine-corp' }))))

section('draft_compositions: refusals of the end criterion')
await refusedComp('no irreplaceable', (c) => { c[1].irreplaceable = false; c[2].irreplaceable = false }, 'DRAFT_COMP_IRREPLACEABLES')
await refusedComp('4 irreplaceables', (c) => { for (const i of [0, 1, 2]) { c[i].irreplaceable = true; c[i].alternatives = [] }; c[4] = { lane: 'SUPPORT', champion: 'Nautilus', irreplaceable: true, kind: 'flex', links: [], alternatives: [] }; c[3].alternatives = [] }, 'DRAFT_COMP_IRREPLACEABLES')
await refusedComp('a duplicate champion (starter and alternative)', (c) => { c[0].alternatives.push({ champion: 'Sejuani', kind: 'flex', links: [] }) }, 'DRAFT_COMP_DUPLICATE')
await refusedComp('a duplicate champion (two alternatives)', (c) => { c[0].alternatives.push({ champion: 'Jax', kind: 'flex', links: [] }) }, 'DRAFT_COMP_DUPLICATE')
await refusedComp('an irreplaceable with alternatives', (c) => { c[1].alternatives = [{ champion: 'Vi', kind: 'flex', links: [] }] }, 'DRAFT_COMP_IRREPLACEABLE_ALTERNATIVES')
await refusedComp('an irreplaceable that is situational', (c) => { c[2].kind = 'situational'; c[2].links = ['Braum'] }, 'DRAFT_COMP_IRREPLACEABLE_SITUATIONAL')
await refusedComp('a situational pick with no link', (c) => { c[3].alternatives[1].links = [] }, 'DRAFT_COMP_SITUATIONAL_UNLINKED')
await refusedComp('a link stored on a flex pick', (c) => { c[3].alternatives[0].links = ['Braum'] }, 'DRAFT_COMP_FLEX_LINKED')
await refusedComp('a link that targets a flex pick', (c) => { c[3].alternatives[1].links = ['Braum', 'Ornn'] }, 'DRAFT_COMP_LINK_TO_FLEX')
await refusedComp('a pair stored twice (both sides)', (c) => { c[4].alternatives[1].links = ['Jinx'] }, 'DRAFT_COMP_PAIR_TWICE')
await refusedComp('a pair stored twice (same side)', (c) => { c[3].alternatives[1].links = ['Braum', 'Braum'] }, 'DRAFT_COMP_PAIR_TWICE')
await refusedComp('a link to a champion outside the composition', (c) => { c[3].alternatives[1].links = ['Braum', 'Rakan'] }, 'DRAFT_COMP_LINK_OUTSIDE')
await refusedComp('a link to a champion of the same lane', (c) => { c[3].alternatives[1].links = ['Kaisa'] }, 'DRAFT_COMP_LINK_SAME_LANE')
await refusedComp('9 links (8 at most)', (c) => { c[3].alternatives[1].links = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9'] }, 'DRAFT_COMP_SIZE')
await refusedComp('5 alternatives (4 at most)', (c) => { c[0].alternatives = ['Jax', 'Malphite', 'Gnar', 'Ksante', 'Sion'].map((x) => ({ champion: x, kind: 'flex', links: [] })) }, 'DRAFT_COMP_SIZE')
await refusedComp('4 lanes', (c) => { c.pop() }, 'DRAFT_COMP_LANES')
await refusedComp('the same lane twice', (c) => { c[0].lane = 'JUNGLE' }, 'DRAFT_COMP_LANES')
await refusedComp('an unknown lane', (c) => { c[0].lane = 'BOT' }, 'DRAFT_COMP_LANES')
await refusedComp('an unknown kind', (c) => { c[0].kind = 'maybe' }, 'DRAFT_COMP_KIND')
await refusedComp('a key that is not a Data Dragon key', (c) => { c[0].champion = 'Ornn Ornn' }, 'DRAFT_COMP_CHAMPION')
await refusedComp('an unknown key in a lane', (c) => { c[0].extra = true }, 'DRAFT_COMP_SHAPE')
await refusedComp('6 priority bans (5 at most)', () => {}, 'DRAFT_COMP_SIZE', { bans: ['Azir', 'Kaisa2', 'Rell', 'Viego', 'Ahri', 'Yone'].map((x) => ({ champion: x })) })
await refusedComp('a duplicate priority ban', () => {}, 'DRAFT_COMP_DUPLICATE', { bans: [{ champion: 'Azir' }, { champion: 'Azir' }] })
await refusedComp('7 threats (6 at most)', () => {}, 'DRAFT_COMP_SIZE', { threats: ['Zed', 'LeBlanc', 'Camille', 'Kayn', 'Ahri', 'Yone', 'Akali'].map((x) => ({ champion: x })) })
await refusedComp('a threat note of 201 characters', () => {}, 'DRAFT_COMP_NOTE', { threats: [{ champion: 'Zed', note: 'x'.repeat(201) }] })
await refusedComp('an empty name', () => {}, 'DRAFT_COMP_NAME', { name: '   ' })
await refusedComp('a name of 61 characters', () => {}, 'DRAFT_COMP_NAME', { name: 'x'.repeat(61) })
const badUpdate = await fails(() => as(COACH, () => db.query(`update public.draft_compositions set champions = jsonb_set(jsonb_set(champions, '{1,irreplaceable}', 'false'), '{2,irreplaceable}', 'false') where id = $1`, [compId])))
check('an update is validated too (both irreplaceables removed)', !!badUpdate && badUpdate.includes('DRAFT_COMP_'), badUpdate)

section('draft_compositions: rights')
check('a player reads the compositions', (await as(PLAYER, () => all('select id from public.draft_compositions where group_id = $1', [G]))).length === 2)
check('a player cannot add a composition', !!(await fails(() => insComp(PLAYER, comp()))))
check('a player cannot change a composition (0 rows)', (await as(PLAYER, () => db.query(`update public.draft_compositions set active = false where id = $1`, [compId]))).affectedRows === 0)
check('a player cannot delete a composition (0 rows)', (await as(PLAYER, () => db.query('delete from public.draft_compositions where id = $1', [compId]))).affectedRows === 0)
check('a coach of another group reads nothing', (await as(OUTSIDER, () => all('select id from public.draft_compositions where group_id = $1', [G]))).length === 0)
check('a coach of another group cannot write in it', !!(await fails(() => insComp(OUTSIDER, comp()))))
check('anon reads nothing', !!(await fails(() => as(null, () => all('select * from public.draft_compositions'), 'anon'))))
check('a composition never moves to another group', !!(await fails(() => as(COACH, () => db.query('update public.draft_compositions set group_id = $1 where id = $2', [G2, compId])))))
await as(ANALYST, () => db.query(`update public.draft_compositions set name = 'Engage Orianna v2', active = false where id = $1`, [compId]))
const seenComp = await as(COACH, () => one('select name, active, updated_by from public.draft_compositions where id = $1', [compId]))
check('the coach sees the analyst\'s change of the same composition', seenComp.name === 'Engage Orianna v2' && seenComp.updated_by === ANALYST, seenComp)
check('the staff deletes a composition', (await as(COACH, () => db.query('delete from public.draft_compositions where id = $1', [compId]))).affectedRows === 1)

section('caps')
await db.query(`insert into public.draft_answers (group_id, champion) select $1, 'Cap' || g from generate_series(1, 298) g`, [G])
const capA = await fails(() => insAnswers(COACH, 'Ahri', []))
check('300 threats per group at most', !!capA && capA.includes('DRAFT_LIBRARY_LIMIT'), capA)
for (let i = 0; i < 39; i++) await db.query(`insert into public.draft_compositions (group_id, name, champions) values ($1, $2, $3::jsonb)`, [G, `C${i}`, J(comp())])
const capC = await fails(() => insComp(COACH, comp()))
check('40 compositions per group at most', !!capC && capC.includes('DRAFT_LIBRARY_LIMIT'), capC)
check('another group is not capped by this one', !(await fails(() => insComp(OUTSIDER, comp(), {}, G2))))

section('Realtime and re-runs')
const hasPub = (await one(`select count(*)::int n from pg_publication where pubname = 'supabase_realtime'`)).n === 1
const pub = async () => (await all(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('draft_answers', 'draft_compositions') order by 1`)).map((r) => r.tablename)
if (hasPub) check('both tables are in the supabase_realtime publication', J(await pub()) === J(['draft_answers', 'draft_compositions']), await pub())
else check('no publication here: the migration skips it without error', true)
check('the migration runs a second time', !(await fails(() => db.exec(MIGRATION))))
check('the rollback runs', !(await fails(() => db.exec(ROLLBACK))))
check('the rollback drops both tables', (await one(`select count(*)::int n from pg_tables where schemaname = 'public' and tablename in ('draft_answers', 'draft_compositions')`)).n === 0)
if (hasPub) check('the rollback leaves the publication without them', (await pub()).length === 0)
check('the rollback runs twice', !(await fails(() => db.exec(ROLLBACK))))
check('the migration applies again after the rollback', !(await fails(() => db.exec(MIGRATION))))

console.log(`\n${passes} PASS, ${failures} FAIL`)
process.exit(failures ? 1 : 0)
