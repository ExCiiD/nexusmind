#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261130090000_access_requests.sql (beta access form, decision 29/11, S-2) and its
 * rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration of the repository.
 * Never on the project's database.
 *
 * - anon and authenticated can neither read nor write public.access_requests, the service role can ;
 * - anon writes only through submit_access_request() with the right form token (Cyber M1), nobody reads the token hash ;
 * - the CHECK constraints refuse a bad Riot ID, region, role, contact ;
 * - the trigger forces status/notified_at, refuses the 4th request from one IP hash within 1 hour, the same Riot ID
 *   twice within 24 hours, and more than 300 in 24 hours ;
 * - private.purge_access_requests() clears IP hashes after 2 days and deletes rows after 180 days, a daily cron runs it ;
 * - the migration and its rollback apply twice.
 * Usage: node scripts/test-access-requests.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261130090000_access_requests.sql'
const migration = readFileSync(join(migDir, NAME), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261130090000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f !== NAME))
// As in production: the service role bypasses RLS (the harness creates it without that attribute).
await db.exec('alter role service_role bypassrls')
await db.exec(migration)
await db.exec(migration)
check('the migration applies twice', true)

const H = (c) => c.repeat(64)
let n = 0
const row = (over = {}) => ({ riot_id: `Player${n++}#EUW`, region: 'euw', main_role: 'mid', contact_kind: 'discord', contact: 'player_1', message: null, lang: 'fr', ip_hash: null, ...over })
async function insert(role, over = {}) {
  const r = row(over)
  await db.exec(`set role ${role}`)
  try {
    await db.query(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, message, lang, consent_at, ip_hash, status, notified_at)
      values ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10)`, [r.riot_id, r.region, r.main_role, r.contact_kind, r.contact, r.message, r.lang, r.ip_hash, over.status ?? 'new', over.notified_at ?? null])
    return null
  } catch (e) { return e.message } finally { await db.exec('reset role') }
}
async function selectAs(role) {
  await db.exec(`set role ${role}`)
  try { await db.query('select * from public.access_requests'); return null } catch (e) { return e.message } finally { await db.exec('reset role') }
}

check('service_role can insert', (await insert('service_role')) === null)
check('anon cannot insert', (await insert('anon')) !== null)
check('authenticated cannot insert', (await insert('authenticated')) !== null)
check('anon cannot read', (await selectAs('anon')) !== null)
check('authenticated cannot read', (await selectAs('authenticated')) !== null)
const rls = (await db.query(`select relrowsecurity from pg_class where oid = 'public.access_requests'::regclass`)).rows[0]
check('RLS is on', rls?.relrowsecurity === true)

// Cyber M1: the site goes through submit_access_request() as anon (publishable key) with the form token.
const TOKEN = 'f'.repeat(48)
async function rpc(role, token, over = {}) {
  const r = row(over)
  await db.exec(`set role ${role}`)
  try {
    await db.query('select public.submit_access_request($1, $2, $3, $4, $5, $6, $7, $8, $9)',
      [token, r.riot_id, r.region, r.main_role, r.contact_kind, r.contact, r.message ?? '', r.lang, r.ip_hash])
    return null
  } catch (e) { return e.message } finally { await db.exec('reset role') }
}
check('rpc refused while no token hash is stored', /access_forbidden/.test(String(await rpc('anon', TOKEN))))
await db.query(`insert into private.access_form_secret (id, token_sha256) values (true, encode(sha256(convert_to($1, 'UTF8')), 'hex'))
  on conflict (id) do update set token_sha256 = excluded.token_sha256`, [TOKEN])
check('rpc as anon with the right token passes', (await rpc('anon', TOKEN)) === null)
check('rpc with a wrong token refused', /access_forbidden/.test(String(await rpc('anon', 'e'.repeat(48)))))
check('rpc with a short token refused', /access_forbidden/.test(String(await rpc('anon', 'f'.repeat(16)))))
check('rpc with a null token refused', /access_forbidden/.test(String(await rpc('anon', null))))
check('authenticated cannot run the rpc', /permission denied/.test(String(await rpc('authenticated', TOKEN))))
check('rpc still applies the CHECKs', (await rpc('anon', TOKEN, { region: 'mars' })) !== null)
const secretRead = async (role) => { await db.exec(`set role ${role}`); try { await db.query('select * from private.access_form_secret'); return null } catch (e) { return e.message } finally { await db.exec('reset role') } }
check('anon and service_role cannot read the token hash', (await secretRead('anon')) !== null && (await secretRead('service_role')) !== null)

check('bad Riot ID refused', (await insert('service_role', { riot_id: 'no-tag' })) !== null)
check('bad region refused', (await insert('service_role', { region: 'mars' })) !== null)
check('bad role refused', (await insert('service_role', { main_role: 'carry' })) !== null)
check('bad Discord contact refused', (await insert('service_role', { contact: 'has space' })) !== null)
check('bad email refused', (await insert('service_role', { contact_kind: 'email', contact: 'nope' })) !== null)
check('valid email accepted', (await insert('service_role', { contact_kind: 'email', contact: 'a.b@example.com' })) === null)
check('message over 1000 refused', (await insert('service_role', { message: 'x'.repeat(1001) })) !== null)

await insert('service_role', { riot_id: 'Forced#EUW', status: 'invited', notified_at: new Date().toISOString() })
const forced = (await db.query(`select status, notified_at from public.access_requests where riot_id = 'Forced#EUW'`)).rows[0]
check('the trigger forces status new and notified_at null', forced?.status === 'new' && forced?.notified_at === null, JSON.stringify(forced))

const ip = []
for (let i = 0; i < 4; i++) ip.push(await rpc('anon', TOKEN, { ip_hash: H('a') }))
check('3 requests from one IP hash pass', ip.slice(0, 3).every((r) => r === null), JSON.stringify(ip))
check('the 4th within an hour is refused', /access_rate_limit/.test(String(ip[3])), String(ip[3]))
check('another IP hash still passes', (await rpc('anon', TOKEN, { ip_hash: H('b') })) === null)
check('same Riot ID twice in 24 h refused', /access_duplicate/.test(String(await rpc('anon', TOKEN, { riot_id: 'forced#euw' }))))

await db.exec('delete from public.access_requests')
await db.exec(`alter table public.access_requests disable trigger access_requests_guard`)
await db.exec(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, lang, consent_at)
  select 'Bulk' || g || '#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now() from generate_series(1, 300) g`)
await db.exec(`alter table public.access_requests enable trigger access_requests_guard`)
check('more than 300 in 24 h refused', /access_rate_limit/.test(String(await insert('service_role'))))

await db.exec('delete from public.access_requests')
await db.exec(`alter table public.access_requests disable trigger access_requests_guard`)
await db.exec(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, lang, consent_at, ip_hash, created_at) values
  ('Old#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '${H('c')}', now() - interval '181 days'),
  ('Mid#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '${H('c')}', now() - interval '3 days'),
  ('New#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '${H('c')}', now())`)
await db.exec(`alter table public.access_requests enable trigger access_requests_guard`)
const purged = Number((await db.query('select private.purge_access_requests() n')).rows[0].n)
const left = (await db.query('select riot_id, ip_hash is not null has_ip from public.access_requests order by riot_id')).rows
check('purge deletes rows older than 180 days', purged === 1 && left.length === 2, JSON.stringify({ purged, left }))
check('purge clears IP hashes older than 2 days only', JSON.stringify(left) === JSON.stringify([{ riot_id: 'Mid#EUW', has_ip: false }, { riot_id: 'New#EUW', has_ip: true }]), JSON.stringify(left))
const job = (await db.query(`select schedule, command from cron.job where jobname = 'access-requests-purge'`)).rows
check('one daily purge job', job.length === 1 && job[0].command.includes('purge_access_requests'), JSON.stringify(job))
const fnExec = (await db.query(`select has_function_privilege('anon', 'private.purge_access_requests()', 'execute') a, has_function_privilege('authenticated', 'private.purge_access_requests()', 'execute') b, has_function_privilege('service_role', 'private.purge_access_requests()', 'execute') c`)).rows[0]
check('anon, authenticated and service_role cannot run the purge (cron runs it as postgres)', !fnExec.a && !fnExec.b && !fnExec.c, JSON.stringify(fnExec))

// The bot deletes its Discord post from day 175 and clears discord_message_id: the purge waits for it, up to day 200.
await db.exec('delete from public.access_requests')
await db.exec(`alter table public.access_requests disable trigger access_requests_guard`)
await db.exec(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, lang, consent_at, discord_message_id, created_at) values
  ('Waiting#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '111111111111111111', now() - interval '185 days'),
  ('Stuck#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '222222222222222222', now() - interval '201 days'),
  ('Cleared#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), null, now() - interval '185 days')`)
await db.exec(`alter table public.access_requests enable trigger access_requests_guard`)
await db.query('select private.purge_access_requests()')
const kept = (await db.query('select riot_id from public.access_requests order by riot_id')).rows.map((r) => r.riot_id)
check('purge waits for the Discord post (185 days, id set), deletes cleared and day-200 rows', JSON.stringify(kept) === JSON.stringify(['Waiting#EUW']), JSON.stringify(kept))
check('a bad Discord message id is refused', (await insert('service_role', { riot_id: 'BadId#EUW' })) === null
  && (await db.query(`update public.access_requests set discord_message_id = 'x' where riot_id = 'BadId#EUW'`).then(() => null, (e) => e.message)) !== null)
await db.query(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, lang, consent_at, discord_message_id)
  values ('Forced2#EUW', 'euw', 'mid', 'discord', 'p_1', 'fr', now(), '333333333333333333')`)
check('the insert trigger clears a caller-supplied discord_message_id', (await db.query(`select discord_message_id from public.access_requests where riot_id = 'Forced2#EUW'`)).rows[0].discord_message_id === null)

await db.exec(rollback)
await db.exec(rollback)
check('the rollback applies twice', true)
const gone = (await db.query(`select to_regclass('public.access_requests') t, to_regclass('private.access_form_secret') s, to_regprocedure('public.submit_access_request(text,text,text,text,text,text,text,text,text)') r, (select count(*) from cron.job where jobname = 'access-requests-purge') j,
  (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'private' and p.proname in ('access_requests_guard', 'purge_access_requests')) f`)).rows[0]
check('rollback removes both tables, the job and the three functions', gone.t === null && gone.s === null && gone.r === null && Number(gone.j) === 0 && Number(gone.f) === 0, JSON.stringify(gone))
await db.exec(migration)
check('the migration applies again after the rollback', true)

console.log(failures ? `\n${failures} failure(s)` : '\nAll checks pass.')
process.exit(failures ? 1 : 0)
