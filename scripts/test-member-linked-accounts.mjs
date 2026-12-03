#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261202160000_member_linked_accounts.sql (a member's linked Riot accounts,
 * published to their groups) and its rollback, on a throw-away Postgres (PGlite 0.3, PostgreSQL 17) rebuilt from every
 * migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-member-linked-accounts.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261202160000_member_linked_accounts.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261202160000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f <= MIGRATION && f !== MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { excid: id(1), mate: id(2), stranger: id(3) }
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'AscendTest', $2), ($3, 'Other', $4)`, [G, U.excid, G2, U.stranger])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'owner', 'ExCiiD'), ($1, $3, 'player', 'Mate'), ($4, $5, 'owner', 'Stranger')`,
  [G, U.excid, U.mate, G2, U.stranger])

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)

async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { rows: r.rows, error: null } } catch (e) { return { rows: [], error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const P = (c) => c.repeat(40)

// ── Writing ─────────────────────────────────────────────────────────────────────────────────────────────────────
let r = await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform) values ('XCXCXC', '3XC', 'EUW1'), ('Kayakoo', 'BEME', 'EUW1') returning user_id, puuid, puuid_status`)
check('the owner publishes two linked accounts (Riot ID + platform)', !r.error && r.rows.length === 2 && r.rows.every((x) => x.user_id === U.excid && x.puuid === null), r.error ?? '')
r = await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform, puuid) values ('SECRET', '501', 'EUW1', $1)`, [P('s')])
check('a client cannot write a puuid (column grant)', r.error !== null)
r = await as(U.excid, `insert into public.member_riot_accounts (user_id, game_name, tag_line, platform) values ($1, 'Fake', 'EUW', 'EUW1')`, [U.mate])
check('a client cannot publish for someone else', r.error !== null)
r = await as(U.excid, `update public.member_riot_accounts set game_name = 'Other' where user_id = $1`, [U.excid])
check('no client update (a new Riot ID is a new row)', r.error !== null)
r = await as(U.excid, `update public.member_riot_accounts set puuid = $1, puuid_status = 'verified'`, [P('k')])
check('… nor a self-verified puuid', r.error !== null)
r = await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform) values ('xcxcxc', '3xc', 'EUW1')`)
check('the same Riot ID twice is refused (case ignored)', r.error !== null)
r = await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform) values ('Bad', 'EUW', 'XX1')`)
check('an unknown platform is refused', r.error !== null)
for (let i = 0; i < 8; i++) await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform) values ($1, 'EUW', 'EUW1')`, [`Smurf${i}`])
r = await as(U.excid, `insert into public.member_riot_accounts (game_name, tag_line, platform) values ('Eleventh', 'EUW', 'EUW1')`)
check('at most 10 accounts per user', /TOO_MANY_ACCOUNTS/.test(r.error ?? ''), r.error ?? 'accepted')

// ── The server verifies (service role, as verify-member-puuid does) ─────────────────────────────────────────────
await db.query(`update public.member_riot_accounts set puuid = $1, puuid_status = 'verified' where game_name = 'Kayakoo'`, [P('k')])
const dup = await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status) values ($1, 'Kayakoo2', 'BEME', 'EUW1', $2, 'verified')`, [U.mate, P('k')]).then(() => null, (e) => e.message)
check('one verified owner per puuid across users', dup !== null)

// ── Cyber LA1: the main wins ────────────────────────────────────────────────────────────────────────────────
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3`, [P('m'), U.mate, G])
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform) values ($1, 'MatesMain', 'EUW', 'EUW1')`, [U.stranger])
await db.query(`update public.member_riot_accounts set puuid = $1, puuid_status = 'verified' where game_name = 'MatesMain'`, [P('m')])
let row = (await db.query(`select puuid, puuid_status from public.member_riot_accounts where game_name = 'MatesMain'`)).rows[0]
check('LA1: linking another member\'s verified main is refused (conflict, puuid cleared)', row.puuid === null && row.puuid_status === 'conflict', JSON.stringify(row))
await db.query(`update public.member_riot_accounts set puuid = $1, puuid_status = 'verified' where game_name = 'Smurf0'`, [P('w')])
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3`, [P('w'), U.stranger, G2])
row = (await db.query(`select puuid, puuid_status from public.member_riot_accounts where game_name = 'Smurf0'`)).rows[0]
check('LA1: a main verified later releases the linked copy (any group)', row.puuid === null && row.puuid_status === 'conflict', JSON.stringify(row))
await db.query(`update public.member_riot_accounts set puuid = $1, puuid_status = 'verified' where game_name = 'Smurf1'`, [P('e')])
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3`, [P('e'), U.excid, G])
row = (await db.query(`select puuid, puuid_status from public.member_riot_accounts where game_name = 'Smurf1'`)).rows[0]
check('LA1: one\'s own main never releases one\'s own linked row', row.puuid === P('e') && row.puuid_status === 'verified', JSON.stringify(row))

// ── Reading ─────────────────────────────────────────────────────────────────────────────────────────────────────
r = await as(U.mate, `select game_name, puuid, puuid_status from public.member_riot_accounts where user_id = $1 order by game_name`, [U.excid])
check('a member of the same group reads them (with the verified puuid)', !r.error && r.rows.length >= 10 && r.rows.some((x) => x.game_name === 'Kayakoo' && x.puuid === P('k')), r.error ?? String(r.rows.length))
r = await as(U.stranger, `select count(*)::int as n from public.member_riot_accounts where user_id <> $1`, [U.stranger])
check('someone sharing no group reads nothing', !r.error && r.rows[0].n === 0, r.error ?? '')
await db.exec('set role anon')
const anon = await db.query(`select count(*)::int as n from public.member_riot_accounts`).then((x) => x.rows[0].n, (e) => e.message)
await db.exec('reset role')
check('anon reads nothing', anon === 0 || /permission denied/.test(String(anon)), String(anon))
r = await as(U.mate, `delete from public.member_riot_accounts where user_id = $1 returning id`, [U.excid])
check('a teammate cannot delete them', r.rows.length === 0)
r = await as(U.excid, `delete from public.member_riot_accounts where game_name = 'XCXCXC' returning id`)
check('the owner unlinks one', !r.error && r.rows.length === 1, r.error ?? '')
const before = (await db.query(`select count(*)::int as n from public.member_riot_accounts where user_id = $1`, [U.excid])).rows[0].n
const delErr = await db.query(`delete from auth.users where id = $1`, [U.excid]).then(() => null, (e) => e.message)
const after = (await db.query(`select count(*)::int as n from public.member_riot_accounts where user_id = $1`, [U.excid])).rows[0].n
check('the accounts go with the account (on delete cascade)', delErr === null && before > 0 && after === 0, delErr ?? `${before} → ${after}`)

// ── Rollback ────────────────────────────────────────────────────────────────────────────────────────────────────
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback applies', err === null, err)
check('the table is gone', (await db.query(`select to_regclass('public.member_riot_accounts') as t`)).rows[0].t === null)
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback is re-runnable', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('the migration applies again after the rollback', err === null, err)

await db.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
