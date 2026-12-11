#!/usr/bin/env node
/**
 * Check of supabase/migrations/20261211150000_admin_access_requests.sql (DevAdmin « Demandes d'accès », DECISIONS 11/12)
 * and of its rollback, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration before it.
 * Never connects to production.
 *
 * - anon, authenticated (not admin) and an admin without the second factor (aal1) get FORBIDDEN from the three functions
 *   and still cannot read or write public.access_requests directly ;
 * - an admin with aal2 lists newest first, filters by status, gets the count per status, and never the IP hash or the
 *   Discord message id ;
 * - the status moves new / invited / declined / spam (back to new clears who and when), a bad status or an unknown id fails ;
 * - « invite » makes one single-use link, valid, hashed in access_invite_links with a note naming the Riot ID, and moves the
 *   request to invited in the same transaction ; a declined or spam request is refused ; a quota error leaves it untouched ;
 * - with a DevAdmin view open, the writes are refused (DEVADMIN_READ_ONLY) and nothing changes, the list still answers ;
 * - the migration and its rollback apply twice.
 * Usage: node scripts/test-admin-access-requests.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const NAME = '20261211150000_admin_access_requests.sql'
const MIG = forPglite(readFileSync(join(migDir, NAME), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261211150000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await db.exec(`create function extensions.digest(t text, a text) returns bytea language sql immutable
  as $f$ select sha256(convert_to(t, 'UTF8')) $f$; grant usage on schema extensions to authenticated, service_role;`)
await replay(db, migrationFiles().filter((f) => f < NAME))
await db.exec('alter role service_role bypassrls')

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
async function as(user, aal, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(user ? { sub: user, aal } : {})])
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claims', '', false)`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const ADMIN = id(1), USER = id(2)
for (const u of [ADMIN, USER]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])

// Three requests, inserted as the database owner (the form's path is tested in test-access-requests.mjs).
const R = []
for (const [i, rid] of ['Alpha#EUW', 'Bravo#EUW', 'Charlie#EUW'].entries()) {
  const row = await one(`insert into public.access_requests (riot_id, region, main_role, contact_kind, contact, message, lang, consent_at, ip_hash)
    values ($1, 'euw', 'mid', 'discord', $2, $3, 'fr', now(), repeat('a', 64)) returning id`, [rid, `contact_${i}`, i === 0 ? null : `Message ${i}`])
  R.push(row.id)
  await db.query(`update public.access_requests set created_at = now() - make_interval(hours => $2) where id = $1`, [row.id, 10 - i])
}

await db.exec(MIG)
await db.exec(MIG)
check('the migration applies twice', true)

const list = (aal = 'aal2', status = null, u = ADMIN) => as(u, aal, async () => (await one('select public.admin_access_requests($1) as r', [status])).r)
const setS = (rid, s, aal = 'aal2', u = ADMIN) => as(u, aal, () => db.query('select public.admin_set_access_request_status($1, $2)', [rid, s]))
const inv = (rid, aal = 'aal2', u = ADMIN) => as(u, aal, async () => (await one('select public.admin_invite_access_request($1) as t', [rid])).t)

// 1. Who ------------------------------------------------------------------------------------------------------------------
const calls = [['list', () => as(null, 'aal2', () => db.query('select public.admin_access_requests()'), 'anon')],
  ['status', () => as(null, 'aal2', () => db.query('select public.admin_set_access_request_status($1, $2)', [R[0], 'spam']), 'anon')],
  ['invite', () => as(null, 'aal2', () => db.query('select public.admin_invite_access_request($1)', [R[0]]), 'anon')]]
for (const [n, fn] of calls) check(`anon cannot call ${n}`, /permission denied|forbidden/i.test(await fails(fn) ?? ''))
check('a non-admin (aal2) is refused: list', /FORBIDDEN/.test(await fails(() => list('aal2', null, USER)) ?? ''))
check('a non-admin (aal2) is refused: status', /FORBIDDEN/.test(await fails(() => setS(R[0], 'spam', 'aal2', USER)) ?? ''))
check('a non-admin (aal2) is refused: invite', /FORBIDDEN/.test(await fails(() => inv(R[0], 'aal2', USER)) ?? ''))
check('an admin without the second factor is refused: list', /FORBIDDEN/.test(await fails(() => list('aal1')) ?? ''))
check('an admin without the second factor is refused: status', /FORBIDDEN/.test(await fails(() => setS(R[0], 'spam', 'aal1')) ?? ''))
check('an admin without the second factor is refused: invite', /FORBIDDEN/.test(await fails(() => inv(R[0], 'aal1')) ?? ''))
check('authenticated cannot read the table directly', /permission denied/.test(await fails(() => as(ADMIN, 'aal2', () => db.query('select * from public.access_requests'))) ?? ''))
check('authenticated cannot update the table directly', /permission denied/.test(await fails(() => as(ADMIN, 'aal2', () => db.query(`update public.access_requests set status = 'spam'`))) ?? ''))
check('nothing changed after the refusals', (await one(`select count(*)::int as n from public.access_requests where status = 'new'`)).n === 3)

// 2. The list -------------------------------------------------------------------------------------------------------------
const all = await list()
check('the admin lists the 3 requests, newest first', all.rows.length === 3 && all.rows[0].riotId === 'Charlie#EUW' && all.rows[2].riotId === 'Alpha#EUW', all.rows.map((r) => r.riotId))
check('the counts per status', all.counts.new === 3 && all.counts.invited === 0 && all.counts.declined === 0 && all.counts.spam === 0, all.counts)
check('the row carries date, Riot ID, region, role, contact, message, status', all.rows[0].region === 'euw' && all.rows[0].mainRole === 'mid' && all.rows[0].contact === 'contact_2' && all.rows[0].message === 'Message 2' && all.rows[0].status === 'new' && !!all.rows[0].createdAt)
check('a request without a message gives null', all.rows[2].message === null)
check('neither the IP hash nor the Discord post id are returned', !JSON.stringify(all).includes('aaaaaaaa') && !/ipHash|discord_message|ip_hash/i.test(JSON.stringify(all)))
check('a bad status filter is refused', /INVALID_STATUS/.test(await fails(() => list('aal2', 'bogus')) ?? ''))

// 3. The status -----------------------------------------------------------------------------------------------------------
await setS(R[0], 'declined')
const d = await one('select status, handled_at, handled_by from public.access_requests where id = $1', [R[0]])
check('declined: status, who and when are kept', d.status === 'declined' && d.handled_at && d.handled_by === ADMIN, d)
await setS(R[1], 'spam')
const f = await list('aal2', 'new')
check('the « new » filter shows only the open request, the counts follow', f.rows.length === 1 && f.rows[0].riotId === 'Charlie#EUW' && f.counts.new === 1 && f.counts.declined === 1 && f.counts.spam === 1, f)
check('the spam filter shows the spam', (await list('aal2', 'spam')).rows.map((r) => r.riotId).join() === 'Bravo#EUW')
await setS(R[0], 'new')
const back = await one('select status, handled_at, handled_by from public.access_requests where id = $1', [R[0]])
check('back to « new » clears who and when', back.status === 'new' && back.handled_at === null && back.handled_by === null, back)
check('a bad status is refused', /INVALID_STATUS/.test(await fails(() => setS(R[0], 'bogus')) ?? ''))
check('an unknown request is refused', /NOT_FOUND/.test(await fails(() => setS(id(999), 'spam')) ?? ''))

// 4. The invitation -------------------------------------------------------------------------------------------------------
const token = await inv(R[0])
check('invite returns a 43-character URL-safe token', /^[A-Za-z0-9_-]{43}$/.test(token), token)
const link = await one('select * from public.access_invite_links order by created_at desc limit 1')
check('the link is stored hashed (never in clear), single-use, valid, made by the admin, noted with the request id, never the Riot ID (AR3)',
  link.token_hash === createHash('sha256').update(token).digest('hex') && link.used_at === null && link.revoked === false
  && link.created_by === ADMIN && link.note === 'Demande ' + R[0] && !link.note.includes('Alpha') && new Date(link.expires_at) > new Date(Date.now() + 13 * 864e5), link)
check('the request is invited, with who and when', (await one('select status, handled_by from public.access_requests where id = $1', [R[0]])).status === 'invited')
const link2 = await inv(R[0])
const links = (await db.query('select id, token_hash, revoked from public.access_invite_links where created_by = $1 order by created_at', [ADMIN])).rows
const reqLink = (await one('select invite_link_id from public.access_requests where id = $1', [R[0]])).invite_link_id
const hashOf = (t) => createHash('sha256').update(t).digest('hex')
const oldGone = !links.some((l) => l.token_hash === hashOf(token) && !l.revoked)
check('AR1: inviting again revokes the earlier unused link (revoked, or already cleaned away) and only the new one stays valid, kept on the request',
  oldGone && links.filter((l) => !l.revoked).length === 1 && links.find((l) => !l.revoked).token_hash === hashOf(link2) && reqLink === links.find((l) => !l.revoked).id, links)
await db.query('update public.access_invite_links set used_at = now() where id = $1', [reqLink])
await inv(R[0])
check('AR1: a link already used is not revoked by a new one', (await one('select revoked from public.access_invite_links where id = $1', [reqLink])).revoked === false)
await setS(R[0], 'declined')
check('declining revokes the request\'s unused link', (await one('select count(*)::int as n from public.access_invite_links where created_by = $1 and not revoked and used_at is null', [ADMIN])).n === 0)
await setS(R[0], 'new')
check('a lost link is made again for an invited request (another token)', link2 !== token && /^[A-Za-z0-9_-]{43}$/.test(link2))
check('a declined request cannot be invited', /INVALID_STATUS/.test(await fails(() => inv(R[1])) ?? ''))
await setS(R[2], 'declined')
check('… nor a refused one', /INVALID_STATUS/.test(await fails(() => inv(R[2])) ?? ''))
check('an unknown request cannot be invited', /NOT_FOUND/.test(await fails(() => inv(id(998))) ?? ''))

// 5. The quota: the request stays as it was -----------------------------------------------------------------------------------
await setS(R[2], 'new')
await db.query('update public.access_invite_links set expires_at = now() + interval \'1 day\' where created_by = $1', [ADMIN])
const quota = await one('select private.invite_link_quota() as q')
let made = (await one('select count(*)::int as n from public.access_invite_links where created_by = $1 and used_at is null and not revoked and expires_at > now()', [ADMIN])).n
while (made < quota.q) { await as(ADMIN, 'aal2', () => db.query('select public.create_access_invite_link($1)', ['x'])); made++ }
check('the quota stops the invitation as INVITE_LINK_QUOTA', /INVITE_LINK_QUOTA/.test(await fails(() => inv(R[2])) ?? ''))
check('… and the request is still « new » (the same transaction)', (await one('select status from public.access_requests where id = $1', [R[2]])).status === 'new')

// 5b. AR2: the codes and links of Settings need the second factor too
const mk = (fn, aal, u = ADMIN) => as(u, aal, () => db.query(fn))
for (const q of ["select public.create_access_invite()", "select public.create_access_invite_link()"]) {
  const n = q.replace("select public.", "")
  check(`AR2: ${n} refuses an admin without the second factor (MFA_REQUIRED)`, /MFA_REQUIRED/.test(await fails(() => mk(q, 'aal1')) ?? ''))
  check(`AR2: ${n} refuses a non-admin (forbidden)`, /forbidden/.test(await fails(() => mk(q, 'aal2', USER)) ?? ''))
}
check('AR2: create_access_invite works with aal2', typeof (await as(ADMIN, 'aal2', async () => (await one('select public.create_access_invite() as c')).c)) === 'string')

// 6. DevAdmin « essai à blanc »: a view open = no write --------------------------------------------------------------------
await db.query('delete from public.access_invite_links where created_by = $1', [ADMIN])
const g = await one(`insert into public.groups (name, kind, created_by) values ('G', 'team', $1) returning id`, [ADMIN])
await db.query(`insert into private.devadmin_sessions (user_id, group_id, view_role, expires_at) values ($1, $2, 'coach', now() + interval '2 hours')`, [ADMIN, g.id])
const beforeView = await one(`select count(*)::int as n from public.access_requests where status = 'new'`)
check('with a view open, a status change is refused', /DEVADMIN_READ_ONLY/.test(await fails(() => setS(R[2], 'spam')) ?? ''))
check('with a view open, an invitation is refused and no link exists', /DEVADMIN_READ_ONLY/.test(await fails(() => inv(R[2])) ?? '')
  && (await one('select count(*)::int as n from public.access_invite_links where created_by = $1', [ADMIN])).n === 0)
check('… nothing changed', (await one(`select count(*)::int as n from public.access_requests where status = 'new'`)).n === beforeView.n)
check('with a view open, the list still answers (a read)', (await list()).rows.length === 3)
await db.query('delete from private.devadmin_sessions where user_id = $1', [ADMIN])
await setS(R[2], 'spam')
check('with the view closed the write goes through again', (await one('select status from public.access_requests where id = $1', [R[2]])).status === 'spam')

// 7. Rollback -------------------------------------------------------------------------------------------------------------
await db.exec(RB)
await db.exec(RB)
check('the rollback applies twice', true)
const gone = await one(`select to_regprocedure('public.admin_access_requests(text)') a, to_regprocedure('public.admin_set_access_request_status(uuid,text)') b,
  to_regprocedure('public.admin_invite_access_request(uuid,integer)') c,
  (select count(*)::int from information_schema.columns where table_name = 'access_requests' and column_name in ('handled_at', 'handled_by')) cols`)
check('the rollback drops the three functions and the two columns', !gone.a && !gone.b && !gone.c && gone.cols === 0, gone)
check('the requests and their status stay', (await one('select count(*)::int as n from public.access_requests')).n === 3)
await db.exec(MIG)
check('the migration applies again after the rollback', (await list()).rows.length === 3)

console.log(failures ? `\n${failures} FAILED` : '\nAll checks passed')
process.exit(failures ? 1 : 0)
