#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261129230000_backups_bucket_pro_limit.sql (backups at 200 MB, Cyber P1 server quota,
 * 29/11/2026) and its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration
 * of the repository. Never on the project's database.
 *
 * - the 'backups' bucket allows 200 MB per file, the rollback puts 50 MB back ;
 * - an account can upload 12 files to its own folder, the 13th is refused ;
 * - an account with 250 MB or more already stored is refused, under it is accepted ;
 * - one account's files never count against another's, and nobody uploads into another's folder ;
 * - private.backup_quota_ok() takes no argument (it cannot read another account's usage), anon cannot run it ;
 * - the migration and its rollback apply twice ; after the rollback the 13th upload passes again (old policy).
 *
 * Storage runs the upload as the `authenticated` role with the caller's JWT: the INSERT below does the same.
 * Usage: node scripts/test-backups-quota.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261129230000_backups_bucket_pro_limit.sql'
const migration = readFileSync(join(migDir, NAME), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261129230000_rollback.sql'), 'utf-8')
const MB = 1024 * 1024

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f !== NAME))
// What the platform grants on storage.objects in production (the Storage API runs as authenticated).
await db.exec('grant select, insert, update, delete on storage.objects to authenticated')

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
let n = 0
/** One upload as `user` into `folder`, `size` bytes. Returns null when accepted, else the error message. */
async function upload(user, folder, size) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, false)`, [user])
  await db.exec('set role authenticated')
  try {
    await db.query(`insert into storage.objects (bucket_id, name, owner, metadata) values ('backups', $1, $2, json_build_object('size', $3::bigint))`, [`${folder}/b${n++}.nexusmind`, user, size])
    return null
  } catch (e) { return e.message } finally { await db.exec('reset role') }
}
const limit = async () => Number((await db.query(`select file_size_limit from storage.buckets where id = 'backups'`)).rows[0].file_size_limit)
const clear = (user) => db.query(`delete from storage.objects where bucket_id = 'backups' and owner = $1`, [user])

check('before: 50 MB per file', await limit() === 50 * MB, String(await limit()))
await db.exec(migration)
await db.exec(migration)
check('the migration applies twice', true)
check('after: 200 MB per file', await limit() === 200 * MB, String(await limit()))

const results = []
for (let i = 0; i < 13; i++) results.push(await upload(A, A, 20 * 1024))
check('12 uploads to my own folder pass', results.slice(0, 12).every((r) => r === null), JSON.stringify(results.slice(0, 12)))
check('the 13th upload is refused', results[12] !== null && /row-level security/i.test(results[12]), String(results[12]))
check("B's quota is untouched by A's files", await upload(B, B, 20 * 1024) === null)
check("B cannot upload into A's folder", (await upload(B, A, 1)) !== null)

await clear(A)
check('249 MB stored: one more file passes (< 250 MB already there)', (await upload(A, A, 249 * MB)) === null && (await upload(A, A, 200 * MB)) === null)
check('449 MB stored: the next upload is refused', (await upload(A, A, 1)) !== null)
await clear(A)
check('exactly 250 MB stored: refused after it', (await upload(A, A, 250 * MB)) === null && (await upload(A, A, 1)) !== null)

const fn = (await db.query(`select p.pronargs, p.prosecdef, p.proconfig, has_function_privilege('anon', p.oid, 'execute') anon_exec,
  has_function_privilege('authenticated', p.oid, 'execute') auth_exec
  from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname = 'backup_quota_ok'`)).rows
check('backup_quota_ok: no argument, security definer, empty search_path', fn.length === 1 && fn[0].pronargs === 0 && fn[0].prosecdef && JSON.stringify(fn[0].proconfig) === JSON.stringify(['search_path=""']), JSON.stringify(fn))
check('backup_quota_ok: authenticated may run it, anon may not', fn.length === 1 && fn[0].auth_exec && !fn[0].anon_exec, JSON.stringify(fn))

await db.exec(rollback)
await db.exec(rollback)
check('the rollback applies twice', true)
check('rollback: 50 MB per file again', await limit() === 50 * MB, String(await limit()))
await clear(A)
const again = []
for (let i = 0; i < 13; i++) again.push(await upload(A, A, 1))
check('rollback: old policy, the 13th upload passes', again.every((r) => r === null), JSON.stringify(again))
check('rollback: still no upload into another folder', (await upload(B, A, 1)) !== null)
const gone = (await db.query(`select 1 from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname = 'backup_quota_ok'`)).rows
check('rollback: backup_quota_ok is dropped', gone.length === 0)

console.log(failures ? `\n${failures} failure(s)` : '\nAll checks pass.')
process.exit(failures ? 1 : 0)
