#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261211100000_group_invite_links.sql (the team pack withdrawn, one invite
 * link per team, made by an app admin) and of its rollback, on a throw-away Postgres (PGlite 0.3.16) rebuilt from the
 * migrations before it. Never connects to production. The team link (admin only, DECISIONS 10/12 last line): who
 * may create it, role caps (7 players, 5 starters, 3 staff), the last seat, owner assignment, GI1-GI3, the rollback.
 *
 * Usage: node scripts/test-group-invite-links.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIG = forPglite(readFileSync(join(migDir, '20261211100000_group_invite_links.sql'), 'utf-8'))
const PACKS = forPglite(readFileSync(join(migDir, '20261210183100_team_invite_packs.sql'), 'utf-8'))
const RB = readFileSync(join(repo, 'supabase/rollback/20261211100000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await db.exec(`create function extensions.digest(t text, a text) returns bytea language sql immutable
  as $f$ select sha256(convert_to(t, 'UTF8')) $f$; grant usage on schema extensions to authenticated, service_role;`)
await replay(db, migrationFiles().filter((f) => f < '20261211'))

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function as(user, fn, role = 'authenticated') {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
const service = (fn) => as(null, fn, 'service_role')
const anon = (fn) => as(null, fn, 'anon')
async function fails(fn) { try { await fn(); return null } catch (e) { return e.message } }
const sha = (t) => createHash('sha256').update(t).digest('hex')

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const ADMIN = id(1), OWNER = id(2), MGR = id(3), COACH = id(4), PLAYER = id(5), OUT = id(6), STAFFMGR = id(7)
const NEW = Array.from({ length: 14 }, (_, i) => id(100 + i))
for (const u of [ADMIN, OWNER, MGR, COACH, PLAYER, OUT, STAFFMGR, ...NEW]) await db.query('insert into auth.users (id) values ($1)', [u])
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])

// ════ Before: two packs made under 20261210183100 ═══════════════════════════════════════════════════════════════════
section('Before the migration: two team packs')
const p1 = await as(ADMIN, () => one(`select public.create_team_invite_pack('Pack Un') as r`))
const p2 = await as(ADMIN, () => one(`select public.create_team_invite_pack('Pack Deux') as r`))
const P1 = p1.r.groupId, P2 = p2.r.groupId
// One sign-up in pack 1, then the hand-over to them: the creator stays « analyst » (the old default).
const l1 = await service(() => one('select public.claim_invite_link($1) as id', [sha(p1.r.tokens[0])]))
await service(() => db.query('select public.bind_invite_link_user($1, $2)', [l1.id, NEW[0]]))
await as(ADMIN, () => db.query('select public.transfer_group_ownership($1, $2)', [P1, NEW[0]]))
check('pack 1: the creator is analyst after the hand-over', (await one('select role from public.group_members where group_id = $1 and user_id = $2', [P1, ADMIN]))?.role === 'analyst')
check('pack 2: the creator is still owner', (await one('select role from public.group_members where group_id = $1 and user_id = $2', [P2, ADMIN]))?.role === 'owner')
const pendingBefore = (await one('select count(*)::int as n from public.access_invite_links where pack_id is not null and used_at is null')).n
check('pending pack links exist (6 + 7)', pendingBefore === 13, pendingBefore)

section('Migration')
// Supabase's auth.users has email_confirmed_at (the PGlite stand-in does not): the migration puts a trigger on it.
await db.exec('alter table auth.users add column if not exists email_confirmed_at timestamptz')
await db.exec(MIG)
check('GI1: every account already there has the beta access', (await one('select count(*)::int as n from private.beta_access')).n === (await one('select count(*)::int as n from auth.users')).n)
check('pack 1: the creator left the group', !(await one('select 1 as x from public.group_members where group_id = $1 and user_id = $2', [P1, ADMIN])))
check('… and the player who joined stays, as owner', (await one('select role from public.group_members where group_id = $1 and user_id = $2', [P1, NEW[0]]))?.role === 'owner')
check('pack 2: the creator, still owner, stays (a group keeps its owner)', (await one('select role from public.group_members where group_id = $1 and user_id = $2', [P2, ADMIN]))?.role === 'owner')
check('the removed seat is kept for the rollback', (await one('select count(*)::int as n from private.pack_creator_seats_removed')).n === 1)
check('pending pack links are gone (revoked, then deleted)', (await one('select count(*)::int as n from public.access_invite_links where pack_id is not null and used_at is null')).n === 0)
check('the used pack link stays', (await one('select count(*)::int as n from public.access_invite_links where pack_id is not null and used_by is not null')).n === 1)
const gone = await one(`select to_regprocedure('public.create_team_invite_pack(text,integer)') a, to_regprocedure('public.revoke_team_invite_pack(uuid)') b,
  to_regprocedure('public.my_team_pack_groups()') c, to_regprocedure('public.invite_link_is_team(text)') d`)
check('pack functions and the creator notices\' sources are dropped', !gone.a && !gone.b && !gone.c && !gone.d, gone)
check('re-running the migration changes nothing', (await fails(() => db.exec(MIG))) === null)

section('Hand-over: no default role any more')
check('without the role: no such function', /does not exist/.test(await fails(() => as(NEW[0], () => db.query('select public.transfer_group_ownership($1, $2)', [P1, ADMIN]))) ?? ''))
await db.query(`insert into public.group_members (group_id, user_id, role, display_name) values ($1, $2, 'player', 'Nyra')`, [P1, NEW[1]])
await db.query(`update public.group_members set display_name = 'Kaito' where group_id = $1 and user_id = $2`, [P1, NEW[0]])
await as(NEW[0], () => db.query(`select public.transfer_group_ownership($1, $2, 'none')`, [P1, NEW[1]]))
const note = await one(`select data from public.notifications where user_id = $1 and type = 'group_ownership_received'`, [NEW[1]])
check('« Quitter le groupe » hand-over: the notification names the former owner', note?.data?.byName === 'Kaito', note)

// ════ The team link (admin only) ═══════════════════════════════════════════════════════════════════════════════════
/** As a signed-in user whose token says aal (aal2: second factor verified). */
async function asAal(user, aal, fn) {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: user, aal })])
  try { return await as(user, fn) } finally { await db.query(`select set_config('request.jwt.claims', '', false)`) }
}
const admin = (fn) => asAal(ADMIN, 'aal2', fn)
const create = (name, days) => admin(() => one('select public.admin_create_team_link($1, $2) as r', [name, days ?? 14]))
const status = async (t) => (await anon(() => one('select public.invite_link_status($1) as s', [sha(t)]))).s
const roles = async (t) => (await anon(() => one('select public.team_invite_link_roles($1) as r', [sha(t)]))).r
const claim = (t, role) => service(() => one('select public.claim_group_invite_link($1, $2) as j', [sha(t), role]))
const reserve = (j, u) => service(() => db.query('select public.reserve_group_invite_link_user($1, $2)', [j, u]))
const confirm = (u) => db.query('update auth.users set email_confirmed_at = now() where id = $1 and email_confirmed_at is null', [u])
let nextUser = 600
const newUser = async () => { const u = id(nextUser++); await db.query('insert into auth.users (id) values ($1)', [u]); return u }
/** A sign-up with the role picked, confirmed: returns the account (null if the role was refused). */
async function signUp(t, role, { confirmed = true } = {}) {
  const j = (await claim(t, role)).j
  if (!j) return null
  const u = await newUser()
  await reserve(j, u)
  if (confirmed) await confirm(u)
  return u
}
const member = (g, u) => one('select role, roles from public.group_members where group_id = $1 and user_id = $2', [g, u])
const ownerOf = async (g) => (await one(`select user_id from public.group_members where group_id = $1 and role = 'owner'`, [g]))?.user_id ?? null
/** Same keys and values, whatever the order (jsonb sorts its keys). */
const same = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b).sort())
const listed =async (g) => (await admin(() => one('select public.admin_team_links() as l'))).l.find((x) => x.groupId === g)

section('Who may create a team link')
const G = (await one(`insert into public.groups (name, created_by) values ('Ascend', $1) returning id`, [OWNER])).id
await db.query(`insert into public.group_members (group_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'manager'), ($1, $4, 'coach')`, [G, OWNER, MGR, COACH])
for (const [who, u] of [['a group owner', OWNER], ['a manager', MGR], ['a coach', COACH], ['an outsider', OUT]]) {
  check(`${who} cannot (even with aal2)`, /FORBIDDEN/.test(await fails(() => asAal(u, 'aal2', () => db.query(`select public.admin_create_team_link('X Team')`))) ?? ''))
}
check('an app admin without the second factor (aal1) cannot', /FORBIDDEN/.test(await fails(() => asAal(ADMIN, 'aal1', () => db.query(`select public.admin_create_team_link('X Team')`))) ?? ''))
check('anon cannot', /permission denied/.test(await fails(() => anon(() => db.query(`select public.admin_create_team_link('X Team')`))) ?? ''))
check('the owner-made link of the first draft is gone', !(await one(`select to_regprocedure('public.create_group_invite_link(uuid,integer)') as f`)).f)
check('a name of 1 or 41 characters: refused', /INVALID_NAME/.test(await fails(() => create('x')) ?? '') && /INVALID_NAME/.test(await fails(() => create('x'.repeat(41))) ?? ''))
const A = (await create('  Team Alpha  ')).r
check('the admin creates it: { groupId, 43-char token }', !!A.groupId && /^[A-Za-z0-9_-]{43}$/.test(A.token), A)
check('the team is new, named, and EMPTY (the admin is not a member)', (await one('select name from public.groups where id = $1', [A.groupId]))?.name === 'Team Alpha'
  && (await one('select count(*)::int as n from public.group_members where group_id = $1', [A.groupId])).n === 0)
check('the site reads « valid », every role open', (await status(A.token)) === 'valid' && same(await roles(A.token), { sub: false, coach: false, manager: false, analyst: false, starter: false }), await roles(A.token))
check('roles of an unknown or malformed token: null', (await roles('nope')) === null && (await anon(() => one(`select public.team_invite_link_roles('zz') as r`))).r === null)

section('Direct access is closed')
for (const t of ['group_invite_links', 'group_invite_link_joins']) {
  check(`authenticated cannot read ${t}`, /permission denied/.test(await fails(() => as(OWNER, () => db.query(`select * from public.${t}`))) ?? ''))
  check(`anon cannot read ${t}`, /permission denied/.test(await fails(() => anon(() => db.query(`select * from public.${t}`))) ?? ''))
}
for (const [fn, args] of [['claim_group_invite_link', [sha(A.token), 'coach']], ['release_group_invite_link', [id(999)]], ['reserve_group_invite_link_user', [id(999), OUT]], ['grant_beta_access', [OUT, 'access_code']]]) {
  const ph = args.map((_, i) => `$${i + 1}`).join(', ')
  check(`authenticated cannot call ${fn}`, /permission denied/.test(await fails(() => as(OUT, () => db.query(`select public.${fn}(${ph})`, args))) ?? ''))
  check(`anon cannot call ${fn}`, /permission denied/.test(await fails(() => anon(() => db.query(`select public.${fn}(${ph})`, args))) ?? ''))
}
for (const q of ['select public.admin_team_links()', `select public.admin_revoke_team_link('${A.groupId}')`, `select public.admin_renew_team_link('${A.groupId}')`]) {
  check(`a non-admin is refused: ${q.split('(')[0].replace('select public.', '')}`, /FORBIDDEN/.test(await fails(() => asAal(OWNER, 'aal2', () => db.query(q))) ?? ''))
}

section('Owner: the first coach; until then the best-ranked arrival holds it')
const aP1 = await signUp(A.token, 'starter')
check('first confirmed (a starter): provisional owner, still a starter', JSON.stringify((await member(A.groupId, aP1))?.roles) === JSON.stringify(['owner', 'starter']))
const pendingSub = await signUp(A.token, 'sub', { confirmed: false })
check('unconfirmed (GI2): not in the team yet', !(await member(A.groupId, pendingSub)))
const m1 = await signUp(A.token, 'manager')
check('a manager arrives: takes the group, the starter is a starter again', (await ownerOf(A.groupId)) === m1 && JSON.stringify((await member(A.groupId, aP1))?.roles) === JSON.stringify(['starter']))
const a1 = await signUp(A.token, 'analyst')
check('an analyst arrives: the manager keeps it', (await ownerOf(A.groupId)) === m1 && (await member(A.groupId, a1))?.role === 'analyst')
const c1 = await signUp(A.token, 'coach')
check('the first coach: owner; the manager is a manager again', (await ownerOf(A.groupId)) === c1 && (await member(A.groupId, m1))?.role === 'manager'
  && JSON.stringify((await member(A.groupId, m1))?.roles) === JSON.stringify(['manager']))
check('one owner only', (await one(`select count(*)::int as n from public.group_members where group_id = $1 and role = 'owner'`, [A.groupId])).n === 1)
check('the group\'s created_by follows the owner', (await one('select created_by from public.groups where id = $1', [A.groupId])).created_by === c1)
const notes = (await db.query(`select user_id, data from public.notifications where type = 'group_ownership_received' and data ->> 'groupId' = $1`, [A.groupId])).rows
check('each automatic owner was notified (starter, manager, coach)', notes.length === 3 && notes.some((n) => n.user_id === c1 && n.data.automatic === true && n.data.formerOwnerRole === 'manager'), notes)
check('the admin is still not a member', !(await member(A.groupId, ADMIN)))

section('Caps: 7 players (5 starters at most), 3 staff')
check('staff is full (coach + manager + analyst): every staff role « complet »', (await roles(A.token)).coach === true && (await roles(A.token)).manager === true && (await roles(A.token)).analyst === true)
check('a second coach: refused', (await claim(A.token, 'coach')).j === null)
for (let i = 0; i < 4; i++) await signUp(A.token, 'starter')
check('5 starters: starter « complet », sub still open', (await roles(A.token)).starter === true && (await roles(A.token)).sub === false)
check('a 6th starter: refused', (await claim(A.token, 'starter')).j === null)
const s2 = await signUp(A.token, 'sub')
check('7 players with the waiting sub: sub « complet » (a waiting seat counts)', !!s2 && (await roles(A.token)).sub === true)
check('an 8th player: refused', (await claim(A.token, 'sub')).j === null)
check('every role full: the site reads « full »', (await status(A.token)) === 'full')
check('an unknown role claims nothing', (await claim(A.token, 'owner')).j === null && (await claim(A.token, 'player')).j === null)
const L1 = await listed(A.groupId)
check('the admin sees seats per role (joined / waiting)', same(L1.joined, { sub: 1, coach: 1, analyst: 1, manager: 1, starter: 5 })
  && same(L1.pending, { sub: 1, coach: 0, analyst: 0, manager: 0, starter: 0 }) && L1.hasOwner === true && L1.caps.players === 7, L1)

section('The last seat, two sign-ups at once')
const B = (await create('Team Bravo')).r
for (let i = 0; i < 2; i++) await signUp(B.token, 'coach')
const r1 = (await claim(B.token, 'manager')).j
const r2 = (await claim(B.token, 'analyst')).j
check('a reservation (account still being created) holds the last staff seat: the second gets nothing', !!r1 && r2 === null)
await service(() => db.query('select public.release_group_invite_link($1)', [r1]))
check('the account could not be created: the seat is free again', !!(await claim(B.token, 'analyst')).j)
check('the claim locks the link\'s row and counts under the lock', /for update/.test((await one(`select prosrc from pg_proc where proname = 'claim_group_invite_link'`)).prosrc))

section('Hand-over by the owner stops the automatic moves')
const C = (await create('Team Charlie')).r
const cs = await signUp(C.token, 'sub')
const cm = await signUp(C.token, 'manager')
check('the manager holds it provisionally', (await ownerOf(C.groupId)) === cm)
await as(cm, () => db.query(`select public.transfer_group_ownership($1, $2, 'manager')`, [C.groupId, cs]))
check('the owner hands it to the sub (any member)', (await ownerOf(C.groupId)) === cs && (await member(C.groupId, cm))?.role === 'manager')
const cc = await signUp(C.token, 'coach')
check('a coach arriving afterwards does not take it', (await ownerOf(C.groupId)) === cs && (await member(C.groupId, cc))?.role === 'coach')
const csNotes = (await db.query(`select data from public.notifications where user_id = $1 and type = 'group_ownership_received'`, [cs])).rows
check('the sub was notified twice: provisional owner, then the hand-over', csNotes.length === 2 && csNotes.some((n) => n.data.automatic !== true), csNotes)

section('Revoke, expiry, renew, rate limit')
check('revoke by the admin', (await admin(() => one('select public.admin_revoke_team_link($1) as r', [C.groupId]))).r === true)
check('… « revoked », no roles, no claim', (await status(C.token)) === 'revoked' && (await roles(C.token)) === null && (await claim(C.token, 'starter')).j === null)
check('… the admin list says revoked', (await listed(C.groupId)).revoked === true && (await listed(C.groupId)).active === false)
const C2 = (await admin(() => one('select public.admin_renew_team_link($1) as t', [C.groupId]))).t
check('renew: a new token works, seats already taken stay taken', (await status(C2)) === 'valid' && (await roles(C2)).manager === false && same((await listed(C.groupId)).joined, { sub: 1, coach: 1, analyst: 0, manager: 1, starter: 0 }))
check('renew a group that has no team link: NOT_FOUND', /NOT_FOUND/.test(await fails(() => admin(() => db.query('select public.admin_renew_team_link($1)', [G]))) ?? ''))
await db.query(`update public.group_invite_links set expires_at = now() - interval '1 minute' where group_id = $1`, [C.groupId])
check('expired: « expired », no claim', (await status(C2)) === 'expired' && (await claim(C2, 'starter')).j === null)
const D = (await create('Team Delta', 365)).r
check('a link lasts 7 days at most (Cyber TA1)', (await one(`select expires_at < now() + interval '7 days 1 minute' as ok from public.group_invite_links where group_id = $1`, [D.groupId])).ok === true)
const made = (await one(`select count(*)::int as n from public.group_invite_links where created_by = $1 and created_at > now() - interval '24 hours'`, [ADMIN])).n
for (let i = made; i < 10; i++) await create(`Team ${i}`)
check('10 links per admin in 24 h, then refused', /TEAM_LINK_RATE_LIMITED/.test(await fails(() => create('Team Eleven')) ?? ''))
await db.query(`update public.group_invite_links set created_at = now() - interval '25 hours' where created_by = $1`, [ADMIN])
const E = (await create('Team Echo')).r
check('… and allowed again 24 h later', !!E.groupId)

section('GI2 / GI3: confirmation within 24 h, stale seats freed')
const jr = (await claim(E.token, 'coach')).j
await db.query(`update public.group_invite_link_joins set claimed_at = now() - interval '11 minutes' where id = $1`, [jr])
check('a reservation older than 10 minutes no longer counts', (await listed(E.groupId)).pending.coach === 0)
const jn = (await claim(E.token, 'coach')).j
check('… and the next claim deletes it', !!jn && (await one('select count(*)::int as n from public.group_invite_link_joins where id = $1', [jr])).n === 0)
const STALE = await newUser()
await reserve(jn, STALE)
await db.query(`update public.group_invite_link_joins set claimed_at = now() - interval '25 hours' where id = $1`, [jn])
check('an unconfirmed seat older than 24 h no longer counts', (await listed(E.groupId)).pending.coach === 0)
await confirm(STALE)
check('… and a confirmation after 24 h does not bind it', !(await member(E.groupId, STALE)) && (await ownerOf(E.groupId)) === null)
const eW = await signUp(E.token, 'analyst')
check('a confirmed sign-up gets no beta access record', !(await one('select 1 as x from private.beta_access where user_id = $1', [eW])))

section('Cyber TA1: a short link, names and owner for the admin, the admin takes back control')
const days = async (g) => Number((await one(`select extract(epoch from expires_at - now()) / 86400 as d from public.group_invite_links where group_id = $1`, [g])).d)
const F = (await admin(() => one(`select public.admin_create_team_link('Team Foxtrot') as r`))).r
check('default expiry: 7 days', Math.abs((await days(F.groupId)) - 7) < 0.01)
const Fshort = (await create('Team Short', 1)).r
check('asked 1 day: 3 days at least', Math.abs((await days(Fshort.groupId)) - 3) < 0.01)
const fP = await signUp(F.token, 'starter')
const fFake = await signUp(F.token, 'coach')
const fCoach = await signUp(F.token, 'coach')
for (const [u, n] of [[fP, 'Kaito'], [fFake, 'Faux Coach'], [fCoach, 'Vrai Coach']]) await db.query('update public.group_members set display_name = $3 where group_id = $1 and user_id = $2', [F.groupId, u, n])
check('the first « coach » took the group', (await ownerOf(F.groupId)) === fFake)
const LF = await listed(F.groupId)
const byName = Object.fromEntries(LF.members.map((m) => [m.name, m]))
check('the admin list shows names, picked roles and the owner, no e-mail', LF.members.length === 3 && byName['Faux Coach']?.isOwner === true && byName['Vrai Coach']?.picked === 'coach'
  && byName['Kaito']?.picked === 'starter' && !JSON.stringify(LF.members).includes('@'), LF.members)
const setOwner = (u, aal = 'aal2', who = ADMIN) => asAal(who, aal, () => db.query('select public.admin_team_link_set_owner($1, $2)', [F.groupId, u]))
const removeSeat = (u, aal = 'aal2', who = ADMIN) => asAal(who, aal, () => db.query('select public.admin_team_link_remove_seat($1, $2)', [F.groupId, u]))
check('set owner: the owner of the team is refused (not an admin)', /FORBIDDEN/.test(await fails(() => setOwner(fCoach, 'aal2', fFake)) ?? ''))
check('set owner: an admin without aal2 is refused', /FORBIDDEN/.test(await fails(() => setOwner(fCoach, 'aal1')) ?? ''))
check('remove seat: a non-admin is refused', /FORBIDDEN/.test(await fails(() => removeSeat(fP, 'aal2', fCoach)) ?? ''))
check('anon cannot call either', /permission denied/.test(await fails(() => anon(() => db.query('select public.admin_team_link_set_owner($1, $2)', [F.groupId, fCoach]))) ?? ''))
check('set owner: someone outside the team is refused', /NOT_A_MEMBER/.test(await fails(() => setOwner(OUT)) ?? ''))
await setOwner(fCoach)
check('the admin makes the real coach the owner; the false one is a coach again', (await ownerOf(F.groupId)) === fCoach
  && JSON.stringify((await member(F.groupId, fFake))?.roles) === JSON.stringify(['coach']))
check('… automatic moves stop, the admin is still not a member', (await one('select auto_owner from public.group_invite_links where group_id = $1', [F.groupId])).auto_owner === null && !(await member(F.groupId, ADMIN)))
check('… the new owner is notified', !!(await one(`select 1 as x from public.notifications where user_id = $1 and type = 'group_ownership_received' and data ->> 'groupId' = $2 and data ->> 'automatic' is null`, [fCoach, F.groupId])))
check('remove seat: the owner is refused (set another first)', /OWNER_FIXED/.test(await fails(() => removeSeat(fCoach)) ?? ''))
await db.query(`insert into private.team_link_admin_log (admin_id, group_id, action, target_user, created_at) values ($1, $2, 'set_owner', $1, now() - interval '13 months')`, [ADMIN, F.groupId])
await removeSeat(fFake)
check('remove seat: the false coach leaves, their seat is free (staff 1/3)', !(await member(F.groupId, fFake)) && (await listed(F.groupId)).joined.coach === 1
  && (await roles(F.token)).coach === false)
const log = (await db.query('select action, target_user from private.team_link_admin_log where group_id = $1 order by id', [F.groupId])).rows
check('both actions are logged; a log line older than 12 months is deleted', log.length === 2 && log[0].action === 'set_owner' && log[1].action === 'remove_seat' && log[1].target_user === fFake, log)
check('the log is not readable by a signed-in user', /permission denied/.test(await fails(() => as(fCoach, () => db.query('select * from private.team_link_admin_log'))) ?? ''))

section('Cyber TA3: a member who leaves frees their seat while the link is usable')
const s5 = []
for (let i = 0; i < 4; i++) s5.push(await signUp(F.token, 'starter'))
check('5 starters: starter « complet »', (await roles(F.token)).starter === true)
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [F.groupId, fP])
check('a starter leaves: the seat is free again', (await roles(F.token)).starter === false && (await listed(F.groupId)).joined.starter === 4)
await admin(() => db.query('select public.admin_revoke_team_link($1)', [F.groupId]))
await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [F.groupId, s5[0]])
check('once the link is revoked, a departure keeps its seat row (history)', (await one(`select count(*)::int as n from public.group_invite_link_joins where group_id = $1 and user_id = $2`, [F.groupId, s5[0]])).n === 1)

section('GI1: a team-link account cannot make links; global cap per 24 h')
check('a team-link account is refused (it is no admin)', /FORBIDDEN/.test(await fails(() => asAal(eW, 'aal2', () => db.query(`select public.admin_create_team_link('Chain')`))) ?? ''))
check('… even as the owner of its team', (await ownerOf(E.groupId)) === eW)
const G5 = (await one(`insert into public.groups (name, created_by) values ('Filler', $1) returning id`, [OWNER])).id
const live = (await one(`select count(*)::int as n from public.group_invite_link_joins where claimed_at > now() - interval '24 hours'`)).n
await db.query(`insert into public.group_invite_link_joins (group_id, role, joined_at) select $1, 'sub', now() from generate_series(1, $2)`, [G5, Math.max(0, 50 - live)])
check('the 51st seat of the day, any team: refused', (await claim(E.token, 'starter')).j === null)
await db.query('delete from public.group_invite_link_joins where group_id = $1', [G5])
check('… and allowed again under the cap', !!(await claim(E.token, 'starter')).j)
const single = await as(ADMIN, () => one(`select public.create_access_invite_link('one') as t`))
const sl = await service(() => one('select public.claim_invite_link($1) as id', [sha(single.t)]))
const SINGLE = await newUser()
await service(() => db.query('select public.bind_invite_link_user($1, $2)', [sl.id, SINGLE]))
check('an account from a single invite link gets the beta access', (await one('select source from private.beta_access where user_id = $1', [SINGLE]))?.source === 'invite_link')
check('a plain account link still reads « valid »', (await status((await as(ADMIN, () => one(`select public.create_access_invite_link('x') as t`))).t)) === 'valid')
await db.query('delete from public.groups where id = $1', [E.groupId])
check('a deleted team takes its link with it', (await one('select count(*)::int as n from public.group_invite_links where group_id = $1', [E.groupId])).n === 0)

section('Definer functions pin search_path')
const DEF = ['admin_create_team_link', 'admin_renew_team_link', 'admin_revoke_team_link', 'admin_team_links', 'team_invite_link_roles', 'claim_group_invite_link',
  'release_group_invite_link', 'reserve_group_invite_link_user', 'invite_link_status', 'transfer_group_ownership', 'bind_invite_link_user', 'grant_beta_access',
  'has_beta_access', 'team_link_seats', 'team_link_admin_ok', 'team_link_new_token', 'group_link_bind_on_confirm', 'admin_team_link_set_owner',
  'admin_team_link_remove_seat', 'team_link_admin_log_write', 'team_link_picked', 'team_link_free_seat_on_leave']
const fns = (await db.query(`select p.proname, p.proconfig from pg_proc p where p.prosecdef and p.proname = any($1)`, [DEF])).rows
check(`${DEF.length} definer functions, each with search_path=""`, fns.length === DEF.length && fns.every((f) => (f.proconfig ?? []).includes('search_path=""')), fns.map((f) => f.proname))

section('Rollback, then the pack migration run again')
await db.exec(RB)
await db.exec(PACKS)
check('group links are gone', (await one(`select to_regclass('public.group_invite_links') as t`)).t === null)
check('the confirmation trigger and the beta-access record are gone', (await one(`select count(*)::int as n from pg_trigger where tgname = 'group_link_bind_on_confirm'`)).n === 0 && (await one(`select to_regclass('private.beta_access') as t`)).t === null)
check('the creator\'s seat is back in pack 1', (await one('select role from public.group_members where group_id = $1 and user_id = $2', [P1, ADMIN]))?.role === 'analyst')
check('pack functions are back', !!(await one(`select to_regprocedure('public.create_team_invite_pack(text,integer)') as f`)).f)
check('the hand-over has its default again', !(await fails(() => as(OWNER, () => db.query('select public.transfer_group_ownership($1, $2)', [G, MGR])))))
check('the rollback runs twice', (await fails(() => db.exec(RB))) === null)

console.log(`\n${passes} PASS, ${failures} FAIL`)
await db.close?.()
process.exit(failures ? 1 : 0)
