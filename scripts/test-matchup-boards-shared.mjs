#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210230000_matchup_boards_shared.sql (« Fiches matchup » shared with a
 * group: public.matchup_boards_shared, its RLS and guard trigger) and its rollback, on a throw-away Postgres (PGlite
 * 0.3.16, PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-matchup-boards-shared.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261210230000_matchup_boards_shared.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261210230000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))

async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
async function code(fn) {
  try { await fn(); return 'OK' } catch (e) { await db.exec('rollback').catch(() => {}); return e.code ?? e.message }
}

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), COACH = u(2), P1 = u(3), P2 = u(4), OUTSIDER = u(5), OWNER2 = u(6)
const G = '1000000a-0000-0000-0000-00000000000b', G2 = '20000000-0000-0000-0000-000000000002'
for (const id of [OWNER, COACH, P1, P2, OUTSIDER, OWNER2]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'G', 'team', $2), ($3, 'G2', 'team', $4)`, [G, OWNER, G2, OWNER2])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values
  ($1, $2, 'owner', 'Owner'), ($1, $3, 'coach', 'Coach'), ($1, $4, 'player', 'P1'), ($1, $5, 'player', 'P2'),
  ($6, $7, 'owner', 'Owner2'), ($6, $8, 'player', 'Out')`, [G, OWNER, COACH, P1, P2, G2, OWNER2, OUTSIDER])

const BOARD = { v: 1, cards: [{ opponent: 'Darius', verdict: 'hard', recap: 'Respect lvl 2' }], pages: [] }
const share = (user, o = {}) => as(user, () => db.query(
  `insert into public.matchup_boards_shared (group_id, owner_id, champion, lane, board) values ($1, $2, $3, $4, $5::jsonb)
   on conflict (group_id, owner_id, champion, lane) do update set board = excluded.board returning id`,
  [o.group ?? G, o.owner ?? user, o.champion ?? 'Garen', o.lane ?? 'top', JSON.stringify(o.board ?? BOARD)]))
const visible = (user) => as(user, async () => (await db.query('select champion, lane, owner_id from public.matchup_boards_shared order by champion')).rows)

section('Writes')
check('a player shares a board with their group', (await code(() => share(P1))) === 'OK')
check('sharing the same champion and lane again replaces it (one row)', (await code(() => share(P1, { board: { ...BOARD, v: 2 } }))) === 'OK'
  && (await db.query('select count(*)::int n, max((board->>\'v\')::int) v from public.matchup_boards_shared')).rows[0].n === 1)
check('nobody shares in a group they are not in', (await code(() => share(OUTSIDER))) === '42501')
check('nobody shares as someone else', (await code(() => share(P2, { owner: P1, champion: 'Darius' }))) === '42501')
check('a bad champion key is refused', (await code(() => share(P1, { champion: "Garen'; drop" }))) === '23514')
check('a bad lane is refused', (await code(() => share(P1, { lane: 'bot' }))) === '23514')
check('a board that is not an object is refused', (await code(() => share(P1, { champion: 'Teemo', board: [1, 2] }))) === '23514')
check('a board over 256 KB is refused', (await code(() => share(P1, { champion: 'Teemo', board: { x: 'a'.repeat(270000) } }))) === '23514')
check('anon cannot write', (await code(() => asAnon(() => db.query(`insert into public.matchup_boards_shared (group_id, owner_id, champion, lane, board) values ($1, $2, 'Garen', 'mid', '{}')`, [G, P1])))) !== 'OK')

section('Reads')
check('every member of the group reads it (owner, coach, player)', (await visible(OWNER)).length === 1 && (await visible(COACH)).length === 1 && (await visible(P2)).length === 1)
check('the sharer reads it', (await visible(P1)).length === 1)
check('a member of another group does not', (await visible(OUTSIDER)).length === 0 && (await visible(OWNER2)).length === 0)
check('anon reads nothing', (await code(() => asAnon(() => db.query('select * from public.matchup_boards_shared')))) !== 'OK'
  || (await asAnon(async () => (await db.query('select * from public.matchup_boards_shared')).rows.length)) === 0)

section('Updates and deletes')
const upd = (user, set) => as(user, () => db.query(`update public.matchup_boards_shared set ${set} where champion = 'Garen'`))
await upd(P2, `board = '{"hacked":true}'::jsonb`)
check("another member cannot change someone's board", (await db.query(`select board ? 'hacked' h from public.matchup_boards_shared`)).rows[0].h === false)
check('the owner cannot move a board to another group', (await code(() => upd(P1, `group_id = '${G2}'`))) !== 'OK')
check('the owner cannot hand a board to someone else', (await code(() => upd(P1, `owner_id = '${P2}'`))) !== 'OK')
await as(P2, () => db.query('delete from public.matchup_boards_shared'))
check("another member cannot delete someone's board", (await db.query('select count(*)::int n from public.matchup_boards_shared')).rows[0].n === 1)

section('Membership')
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, P1])
check('a player who leaves takes their boards out of sight', (await visible(OWNER)).length === 0)
check('…and cannot share there any more', (await code(() => share(P1, { champion: 'Teemo' }))) === '42501')
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'P1')`, [G, P1])
check('back in the group, the board is visible again', (await visible(COACH)).length === 1)
check('the owner deletes their board', (await code(() => as(P1, () => db.query(`delete from public.matchup_boards_shared where champion = 'Garen'`)))) === 'OK'
  && (await db.query('select count(*)::int n from public.matchup_boards_shared')).rows[0].n === 0)

section('Write limit (MB1)')
const resetWrites = () => db.query('delete from private.matchup_board_writes')
await resetWrites()
let limitErr = 'OK', n = 0
for (; n < 11 && limitErr === 'OK'; n++) limitErr = await code(() => share(P2, { champion: 'Ornn', lane: 'top', board: { ...BOARD, v: n } }))
check('10 writes a minute per owner, the 11th is refused', limitErr === 'P0001' && n === 11, `${limitErr} after ${n}`)
check('the limit is per owner (another member still writes)', (await code(() => share(P1, { champion: 'Ornn', lane: 'top' }))) === 'OK')
check('clients cannot read or clear the bookkeeping', (await code(() => as(P2, () => db.query('delete from private.matchup_board_writes')))) !== 'OK')
await db.query("update private.matchup_board_writes set at = now() - interval '2 minutes'")
check('a minute later, writes go through again', (await code(() => share(P2, { champion: 'Ornn', lane: 'top' }))) === 'OK')
await db.query("delete from public.matchup_boards_shared where champion = 'Ornn'")

section('Cap')
let capErr = 'OK'
for (let i = 0; i < 61 && capErr === 'OK'; i++) { await resetWrites(); capErr = await code(() => share(P2, { champion: `Champ${String.fromCharCode(65 + (i % 26))}${i}`, lane: 'mid' })) }
check('60 boards per owner and group, the 61st is refused', capErr === 'P0001', capErr)
await resetWrites()
check('the cap counts per group (another member still shares)', (await code(() => share(P1, { champion: 'Teemo' }))) === 'OK')

section('Account deletion')
await db.query('delete from auth.users where id = $1', [P2])
check("a deleted account's boards go", (await db.query('select count(*)::int n from public.matchup_boards_shared where owner_id = $1', [P2])).rows[0].n === 0)

section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
check('the tables are gone', (await db.query(`select to_regclass('public.matchup_boards_shared') a, to_regclass('private.matchup_board_writes') b`)).rows[0].a === null && (await db.query(`select to_regclass('private.matchup_board_writes') b`)).rows[0].b === null)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
