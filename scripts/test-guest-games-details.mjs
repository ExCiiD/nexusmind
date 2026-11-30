#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261129235000_guest_games_details.sql (champion, K/D/A and teammates of
 * a guest's team games, T-6) and its rollback, on a throw-away Postgres (PGlite 0.3, PostgreSQL 17) rebuilt from every
 * migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-guest-games-details.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261129235000_guest_games_details.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261129235000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { owner: id(1), coach: id(2), analyst: id(4), player: id(5), outsider: id(7) }
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
const PUUID = (c) => `${c}`.repeat(30)

await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2), ($3, 'Other', $4)`, [G, U.owner, G2, U.outsider])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, riot_id) values
  ($1, $2, 'owner', 'Owner', null), ($1, $3, 'coach', 'Coach', null), ($1, $4, 'analyst', 'Analyst', null),
  ($1, $5, 'player', 'Player', 'Player#EUW'), ($6, $7, 'owner', 'Out', null)`, [G, U.owner, U.coach, U.analyst, U.player, G2, U.outsider])

async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { rows: r.rows, error: null } } catch (e) { return { rows: [], error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const record = (user, games) => as(user, 'select public.record_guest_games($1, $2::jsonb) as n', [G, JSON.stringify(games)])

const added = await as(U.coach, `select public.add_group_guest($1, null, 'Tryout', 'EUW', 'EUW1', 'riot_id', null, null) as id`, [G])
const guestId = added.rows[0]?.id
check('setup: a guest exists', !!guestId, added.error)
await db.query(`update public.group_guest_players set puuid = $1, puuid_status = 'verified' where id = $2`, [PUUID('t'), guestId])

const base = (over = {}) => ({ guest_id: guestId, match_id: 'EUW1_7000000001', queue_id: 440, played_at: '2026-11-28T20:00:00Z', win: true, teammates: 2, ...over })
const details = { champion: 'MonkeyKing', kills: 5, deaths: 2, assists: 7, teammate_puuids: [PUUID('a'), PUUID('b')], teammate_names: ['Alpha', 'Bravo'] }

// A game recorded before the migration, with no details.
check('setup: an old game without details', (await record(U.coach, [base()])).rows[0]?.n === 1)

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)

const row = async (matchId = 'EUW1_7000000001') => (await db.query('select * from public.group_guest_games where guest_id = $1 and match_id = $2', [guestId, matchId])).rows[0]
check('the old game is still there, details null', (await row())?.champion === null && (await row())?.teammates === 2)

// Completing an old game, never overwriting.
check('the next detection completes the old game (1 row)', (await record(U.coach, [base(details)])).rows[0]?.n === 1)
const done = await row()
check('champion and K/D/A are stored', done.champion === 'MonkeyKing' && done.kills === 5 && done.deaths === 2 && done.assists === 7)
check('teammates are stored in order', JSON.stringify(done.teammate_puuids) === JSON.stringify([PUUID('a'), PUUID('b')]) && JSON.stringify(done.teammate_names) === JSON.stringify(['Alpha', 'Bravo']))
check('sending it again changes nothing (0 row)', (await record(U.coach, [base({ ...details, champion: 'Ahri', kills: 0 })])).rows[0]?.n === 0)
check('details already there are never overwritten', (await row()).champion === 'MonkeyKing' && (await row()).kills === 5)
check('an old desktop (no details) leaves them in place', (await record(U.coach, [base()])).rows[0]?.n === 0 && (await row()).champion === 'MonkeyKing')

// New games with details, and the same game twice in one batch.
const two = await record(U.coach, [base({ ...details, match_id: 'EUW1_7000000002' }), base({ ...details, match_id: 'EUW1_7000000002' })])
check('the same game twice in one batch is recorded once', !two.error && two.rows[0]?.n === 1, two.error)
const dup = await record(U.coach, [base({ match_id: 'EUW1_7000000006' }), base({ ...details, match_id: 'EUW1_7000000006' })])
check('G3: in a batch with the same game twice, the copy with details is kept', !dup.error && (await row('EUW1_7000000006'))?.champion === 'MonkeyKing', dup.error)
check('a game without details is still accepted', (await record(U.coach, [base({ match_id: 'EUW1_7000000003' })])).rows[0]?.n === 1)

// Rights: still staff only.
check('a player cannot record games', /FORBIDDEN/.test((await record(U.player, [base({ ...details, match_id: 'EUW1_8' })])).error ?? ''))
check('an analyst cannot record games', /FORBIDDEN/.test((await record(U.analyst, [base({ ...details, match_id: 'EUW1_8' })])).error ?? ''))
check('an outsider cannot record games', /FORBIDDEN|NOT_FOUND/.test((await record(U.outsider, [base({ ...details, match_id: 'EUW1_8' })])).error ?? ''))
check('a player cannot write the details directly', (await as(U.player, `update public.group_guest_games set champion = 'Teemo'`)).error !== null || (await row()).champion === 'MonkeyKing')
check('the coach cannot write the details directly either', (await as(U.coach, `update public.group_guest_games set champion = 'Teemo'`)).error !== null || (await row()).champion === 'MonkeyKing')
check('members read the details', (await as(U.player, `select champion, teammate_names from public.group_guest_games where match_id = 'EUW1_7000000001'`)).rows[0]?.champion === 'MonkeyKing')
check('an outsider reads none', (await as(U.outsider, 'select match_id from public.group_guest_games')).rows.length === 0)

// Validation: every bad detail is INVALID and nothing is written.
let badN = 0
const bad = async (label, over) => {
  const matchId = `EUW1_91${String(++badN).padStart(4, '0')}`
  const r = await record(U.coach, [base({ ...details, match_id: matchId, ...over })])
  check(`INVALID: ${label}`, /INVALID/.test(r.error ?? '') && !(await row(matchId)), r.error ?? `n=${r.rows[0]?.n}`)
}
await bad('a champion with markup', { champion: '<img src=x>' })
await bad('a champion too long', { champion: 'A'.repeat(31) })
await bad('a negative K/D/A', { deaths: -1 })
await bad('a K/D/A above 200', { kills: 201 })
await bad('a K/D/A only half there', { kills: 3, deaths: null, assists: null })
await bad('a K/D/A as text', { kills: 'five' })
await bad('more teammates than the count', { teammate_puuids: [PUUID('a'), PUUID('b'), PUUID('c')], teammate_names: ['A', 'B', 'C'] })
await bad('names and puuids of different lengths', { teammate_names: ['Alpha'] })
await bad('puuids without names', { teammate_names: null })
await bad('a puuid with a quote', { teammate_puuids: [`${PUUID('a')}'`, PUUID('b')] })
await bad('a puuid too short', { teammate_puuids: ['abc', PUUID('b')] })
await bad('a name with a control character', { teammate_names: ['Al\u0007pha', 'Bravo'] })
await bad('an empty name', { teammate_names: ['', 'Bravo'] })
await bad('a name too long', { teammate_names: ['N'.repeat(33), 'Bravo'] })
await bad('teammates as a string', { teammate_puuids: 'abc' })
await bad('teammates as an object', { teammate_puuids: { a: 1 } })
await bad('a teammate as a number', { teammate_puuids: [1, PUUID('b')] })
await bad('a nested array', { teammate_names: [['Alpha'], 'Bravo'] })
check('more than 200 games is still INVALID', /INVALID/.test((await record(U.coach, Array.from({ length: 201 }, (_, i) => base({ match_id: `EUW1_${i}` })))).error ?? ''))
check('the constraint holds without the RPC (service role)', await db.query(
  `insert into public.group_guest_games (guest_id, group_id, match_id, teammates, teammate_puuids, teammate_names) values ($1, $2, 'EUW1_9000000002', 2, $3, $4)`,
  [guestId, G, [PUUID('a')], ['A']]).then(() => false, () => true))

// Rollback.
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback applies', err === null, err)
const cols = (await db.query(`select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'group_guest_games' and column_name in ('champion', 'kills', 'deaths', 'assists', 'teammate_puuids', 'teammate_names')`)).rows[0].n
check('the rollback drops the detail columns', cols === 0)
check('the games themselves stay', (await db.query('select count(*)::int as n from public.group_guest_games where guest_id = $1', [guestId])).rows[0].n === 4)
check('after the rollback a desktop sending details still records (fields ignored)', (await record(U.coach, [base({ ...details, match_id: 'EUW1_7000000004' })])).rows[0]?.n === 1)
check('after the rollback a player still cannot record', /FORBIDDEN/.test((await record(U.player, [base({ match_id: 'EUW1_7000000005' })])).error ?? ''))
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('the migration applies again after the rollback', err === null, err)

await db.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
