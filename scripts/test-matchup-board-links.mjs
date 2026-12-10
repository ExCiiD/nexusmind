#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261210230100_matchup_board_links.sql (« Fiches matchup » shared by code
 * with any Ascend player) and its rollback, on a throw-away Postgres (PGlite 0.3.16) rebuilt from every migration.
 * Never connects to production.
 *
 * Usage: node scripts/test-matchup-board-links.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261210230100_matchup_board_links.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261210230100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`); if (ok) passes++; else failures++ }
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
async function asAnon(fn) { await db.query(`select set_config('request.jwt.claim.sub', '', false)`); await db.exec('set role anon'); try { return await fn() } finally { await db.exec('reset role') } }
async function code(fn) { try { await fn(); return 'OK' } catch (e) { await db.exec('rollback').catch(() => {}); return e.code ?? e.message } }

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const A = u(1), B = u(2), C = u(3)
for (const id of [A, B, C]) await db.query('insert into auth.users (id) values ($1)', [id])
const BOARD = { v: 1, cards: [{ id: 'c1', opponent: 'Darius', verdict: 'hard', content: { recap: 'Respect lvl 2' } }], pages: [] }
const create = (user, o = {}) => as(user, async () => (await db.query('select public.create_matchup_board_link($1, $2, $3::jsonb) as c',
  [o.champion ?? 'Jax', o.lane ?? 'top', JSON.stringify(o.board ?? BOARD)])).rows[0].c)
const read = (user, c) => as(user, async () => (await db.query('select public.read_matchup_board_link($1) as r', [c])).rows[0].r)
const resetReads = () => db.query('delete from private.matchup_link_reads')

section('Create')
const c1 = await create(A)
check('a signed-in player gets a 16-character code', /^[A-Za-z0-9]{16}$/.test(c1), c1)
check('codes differ', (await create(A)) !== c1)
check('bad champion / lane / board are refused', (await code(() => create(A, { champion: "x'" }))) === '23514' && (await code(() => create(A, { lane: 'bot' }))) === '23514' && (await code(() => create(A, { board: [1] }))) === '23514')
check('anon cannot create', (await code(() => asAnon(() => db.query(`select public.create_matchup_board_link('Jax', 'top', '{}'::jsonb)`)))) !== 'OK')

section('Read')
const r = await read(B, c1)
check('any signed-in player reads a board by its code', r?.champion === 'Jax' && r?.lane === 'top' && r?.board?.cards?.[0]?.opponent === 'Darius')
check('nothing of the sharer travels (no owner id, no name)', r && !('owner_id' in r) && !JSON.stringify(r).includes(A))
check('a wrong or malformed code reads nothing', (await read(B, 'AAAAAAAAAAAAAAAA')) === null && (await read(B, "x' or 1=1")) === null)
check('anon cannot read', (await code(() => asAnon(() => db.query('select public.read_matchup_board_link($1)', [c1])))) !== 'OK')
check('nobody reads the table directly', (await code(() => as(B, () => db.query('select * from public.matchup_board_links')))) !== 'OK'
  || (await as(B, async () => (await db.query('select * from public.matchup_board_links')).rows.length)) === 0)
check('nobody writes the table directly', (await code(() => as(B, () => db.query(`insert into public.matchup_board_links (code, owner_id, champion, lane, board) values ('BBBBBBBBBBBBBBBB', $1, 'Jax', 'top', '{}')`, [B])))) !== 'OK')
await db.query(`update public.matchup_board_links set expires_at = now() - interval '1 minute' where code = $1`, [c1])
check('an expired code reads nothing', (await read(B, c1)) === null)

section('Anti-guessing')
await resetReads()
let lookups = 0, last = 'OK'
for (; lookups < 31 && last === 'OK'; lookups++) last = await code(() => read(C, 'CCCCCCCCCCCCCCCC'))
check('30 lookups an hour per reader, the 31st is refused', last === 'P0001' && lookups === 31, `${last} after ${lookups}`)
check('…per reader (another one still reads)', (await code(() => read(B, 'CCCCCCCCCCCCCCCC'))) === 'OK')
await resetReads()

section('Owner')
const mine = await as(A, async () => (await db.query('select code from public.list_my_matchup_board_links()')).rows.map((x) => x.code))
check('the owner lists their live codes (not the expired one)', mine.length === 1 && !mine.includes(c1))
check('another player lists none of them', (await as(B, async () => (await db.query('select * from public.list_my_matchup_board_links()')).rows.length)) === 0)
check('another player cannot revoke a code', (await as(B, async () => (await db.query('select public.revoke_matchup_board_link($1) as ok', [mine[0]])).rows[0].ok)) === false)
check('the owner revokes it, it reads nothing after', (await as(A, async () => (await db.query('select public.revoke_matchup_board_link($1) as ok', [mine[0]])).rows[0].ok)) === true && (await read(B, mine[0])) === null)

section('Limits')
await db.query('delete from public.matchup_board_links')
let made = 0, lim = 'OK'
for (; made < 11 && lim === 'OK'; made++) lim = await code(() => create(B, { champion: `Champ${made}A` }))
check('10 codes an hour per owner, the 11th is refused', lim === 'P0001' && made === 11, `${lim} after ${made}`)
await db.query(`update public.matchup_board_links set created_at = now() - interval '2 hours'`)
made = 0; lim = 'OK'
for (; made < 11 && lim === 'OK'; made++) lim = await code(() => create(B, { champion: `Champ${made}B` }))
check('20 live codes per owner at most', lim === 'P0001' && (await db.query('select count(*)::int n from public.matchup_board_links where owner_id = $1', [B])).rows[0].n === 20)
await db.query('delete from auth.users where id = $1', [B])
check("a deleted account's codes go", (await db.query('select count(*)::int n from public.matchup_board_links where owner_id = $1', [B])).rows[0].n === 0)

section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback applies', err === null, err)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
check('the tables are gone', (await db.query(`select to_regclass('public.matchup_board_links') a, to_regclass('private.matchup_link_reads') b`)).rows[0].a === null)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
