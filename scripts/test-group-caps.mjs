#!/usr/bin/env node
/**
 * Check of lot 1 of docs/notes/SPEC_STRUCTURES_11-12.md (DECISIONS 11/12 « Taille des groupes et structures »,
 * « trous T1-T4 »): supabase/migrations/20261212100000_group_caps.sql and 20261212100100_team_link_caps_v2.sql, and
 * their rollbacks, on a throw-away Postgres (PGlite 0.3.16, PostgreSQL 17) rebuilt from every migration before them.
 * Never connects to production.
 *
 * - 6th starter, 4th sub, 9th player, 6th staff, 6th tryout refused (GROUP_FULL, the quota in DETAIL) ;
 * - a player who is also staff counts as a player only, the owner role alone counts nowhere, an owner who plays
 *   counts as a player (T4), an owner's staff label never counts as staff ;
 * - tryouts outside the 8 players, 5 at most at once (T1) ; a guest being merged is counted once ;
 * - a coaching group has no limit ; a group already over: removal, starter to sub, role removal pass, additions refused ;
 * - the last seat: the first addition passes, the next is refused, the guard locks the group's row ;
 * - join_group, set_roster_roles, add_group_guest, confirm_guest_merge, transfer_group_ownership, the trial's tryout and
 *   the team link (claim, binding, set owner, admin list, /invite status) all go through the rule ;
 * - group_caps_status for a member, refused to others ;
 * - the rollbacks put the former behaviour back and run twice, the migrations run twice.
 * Usage: node scripts/test-group-caps.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const N1 = '20261212100000_group_caps.sql', N2 = '20261212100100_team_link_caps_v2.sql'
const MIG1 = forPglite(readFileSync(join(migDir, N1), 'utf-8'))
const MIG2 = forPglite(readFileSync(join(migDir, N2), 'utf-8'))
const RB1 = readFileSync(join(repo, 'supabase/rollback/20261212100000_rollback.sql'), 'utf-8')
const RB2 = readFileSync(join(repo, 'supabase/rollback/20261212100100_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await db.exec(`create function extensions.digest(t text, a text) returns bytea language sql immutable
  as $f$ select sha256(convert_to(t, 'UTF8')) $f$; grant usage on schema extensions to authenticated, service_role;`)
await replay(db, migrationFiles().filter((f) => f < N1))
section('Migrations')
check('20261212100000 applies', (await failsMsg(() => db.exec(MIG1))) === null)
check('20261212100100 applies', (await failsMsg(() => db.exec(MIG2))) === null)
check('both run a second time', (await failsMsg(() => db.exec(MIG1 + MIG2))) === null)

const one = async (sql, params) => (await db.query(sql, params)).rows[0]
async function failsMsg(fn) { try { await fn(); return null } catch (e) { return e.message } }
/** The error ({ message, detail }) or null. */
async function err(fn) { try { await fn(); return null } catch (e) { return { message: e.message, detail: e.detail ?? null } } }
const full = (e, quota) => e?.message === 'GROUP_FULL' && e.detail === quota
async function as(user, fn, { aal = 'aal1', role = 'authenticated' } = {}) {
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(user ? { sub: user, aal } : {})])
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? ''])
  await db.exec(`set role ${role}`)
  try { return await fn() } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claims', '', false)`)
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const service = (fn) => as(null, fn, { role: 'service_role' })
const anon = (fn) => as(null, fn, { role: 'anon' })
const sha = (t) => createHash('sha256').update(t).digest('hex')

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
let nextUser = 10
const newUser = async () => { const u = id(nextUser++); await db.query('insert into auth.users (id) values ($1)', [u]); return u }
const ADMIN = await newUser()
await db.query('insert into public.app_admins (user_id) values ($1)', [ADMIN])

/** A group with its owner (roles given, owner first). */
async function group(kind = 'team', ownerRoles = ['owner']) {
  const owner = await newUser()
  const g = (await one(`insert into public.groups (name, kind, created_by) values ('G', $1, $2) returning id`, [kind, owner])).id
  await db.query('insert into public.group_members (group_id, user_id, roles) values ($1, $2, $3::text[])', [g, owner, ownerRoles])
  return { g, owner }
}
/** A member added directly (as the database owner: the guard still runs). */
async function add(g, roles, extra = {}) {
  const u = await newUser()
  await db.query('insert into public.group_members (group_id, user_id, roles, puuid, puuid_status) values ($1, $2, $3::text[], $4, $5)',
    [g, u, roles, extra.puuid ?? null, extra.puuid ? 'verified' : null])
  return u
}
const addMany = async (g, roles, n) => { const r = []; for (let i = 0; i < n; i++) r.push(await add(g, roles)); return r }
let guestNo = 0
async function guest(g, roles, extra = {}) {
  guestNo++
  return (await one(`insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform, roles, puuid, puuid_status, merge_candidate_user_id)
    values ($1, $2, $2, 'EUW', 'EUW1', $3::text[], $4, $5, $6) returning id`,
    [g, `Guest${guestNo}`, roles, extra.puuid ?? null, extra.puuid ? (extra.status ?? 'verified') : null, extra.candidate ?? null])).id
}
const counts = async (g) => (await one('select private.group_counts($1) as c', [g])).c
const guardOff = () => db.exec('alter table public.group_members disable trigger group_members_zz_caps_guard')
const guardOn = () => db.exec('alter table public.group_members enable trigger group_members_zz_caps_guard')
const P = (n) => `PUUID_${String(n).padStart(30, '0')}`

// ════ The quotas ═══════════════════════════════════════════════════════════════════════════════════════════════════
section('Starters, subs, players')
{
  const { g } = await group()
  check('the owner alone counts in no quota', Object.values(await counts(g)).every((n) => n === 0) && Object.keys(await counts(g)).length === 5, await counts(g))
  await addMany(g, ['starter'], 5)
  const e6 = await err(() => add(g, ['starter']))
  check('6th starter refused: GROUP_FULL, starters', full(e6, 'starters'), e6)
  await addMany(g, ['sub'], 3)
  const e9 = await err(() => add(g, ['sub']))
  check('9th player refused: GROUP_FULL, players', full(e9, 'players'), e9)
  check('… whatever the role (starter): players', full(await err(() => add(g, ['starter'])), 'players'))
  check('the group holds 8 players, 5 starters, 3 subs', (await counts(g)).players === 8 && (await counts(g)).starters === 5 && (await counts(g)).subs === 3, await counts(g))
}
{
  const { g } = await group()
  await addMany(g, ['starter'], 2); await addMany(g, ['sub'], 3)
  const e = await err(() => add(g, ['sub']))
  check('4th sub refused (6 players): GROUP_FULL, subs', full(e, 'subs'), e)
  check('… a starter still fits', (await err(() => add(g, ['starter']))) === null)
}

section('Staff')
{
  const { g, owner } = await group()
  for (const r of ['coach', 'coach', 'manager', 'analyst', 'manager']) await add(g, [r])
  const e = await err(() => add(g, ['analyst']))
  check('6th staff refused: GROUP_FULL, staff', full(e, 'staff'), e)
  check('a coach who plays (coach + starter) fits: a player only', (await err(() => add(g, ['coach', 'starter']))) === null)
  check('… staff still 5, starters 1', (await counts(g)).staff === 5 && (await counts(g)).starters === 1, await counts(g))
  check('a staff member who also tries out (analyst + tryout) is not staff', (await err(() => add(g, ['analyst', 'tryout']))) === null && (await counts(g)).staff === 5)
  await db.query(`update public.group_members set roles = array['owner', 'coach', 'manager'] where group_id = $1 and user_id = $2`, [g, owner])
  check('the owner\'s staff labels never count as staff', (await counts(g)).staff === 5, await counts(g))
  const c = await add(g, ['sub'])
  const e2 = await err(() => db.query(`update public.group_members set roles = array['coach'] where group_id = $1 and user_id = $2`, [g, c]))
  check('a sub who becomes coach only (staff full): refused', full(e2, 'staff'), e2)
}

section('T4: the owner who plays')
{
  const { g } = await group('team', ['owner', 'starter'])
  check('the owner starter counts as a player', (await counts(g)).starters === 1 && (await counts(g)).staff === 0)
  await addMany(g, ['starter'], 4)
  check('5th starter beside the playing owner refused', full(await err(() => add(g, ['starter'])), 'starters'))
}

section('T1: tryouts')
{
  const { g } = await group()
  await addMany(g, ['starter'], 5); await addMany(g, ['sub'], 3)
  await addMany(g, ['tryout'], 3); await guest(g, ['tryout']); await guest(g, ['tryout'])
  check('tryouts beside 8 players: outside the quota (5 of them, members and guests)', (await counts(g)).tryouts === 5 && (await counts(g)).players === 8, await counts(g))
  check('6th tryout (member) refused: GROUP_FULL, tryouts', full(await err(() => add(g, ['tryout'])), 'tryouts'))
  check('6th tryout (guest) refused too', full(await err(() => guest(g, ['tryout'])), 'tryouts'))
}

section('A guest being merged is counted once, with the roles of both (Cyber GC2)')
{
  const { g } = await group()
  await add(g, ['starter'], { puuid: P(1) })
  await guest(g, ['starter'], { puuid: P(1) })
  check('same verified puuid: one starter', (await counts(g)).starters === 1, await counts(g))
  const m2 = await add(g, ['sub'])
  await guest(g, ['sub'], { candidate: m2 })
  check('merge candidate already a member: one sub', (await counts(g)).subs === 1, await counts(g))
  await guest(g, ['sub'])
  check('a guest of nobody counts', (await counts(g)).subs === 2)
  await add(g, ['tryout'], { puuid: P(4) })
  await guest(g, ['starter'], { puuid: P(4), status: 'conflict' })
  check('a guest whose puuid is not verified is a person of their own', (await counts(g)).starters === 2 && (await counts(g)).tryouts === 1, await counts(g))
  const coach = await add(g, ['coach'], { puuid: P(5) })
  await guest(g, ['starter'], { puuid: P(5) })
  check('a coach tied to a starter guest counts as one starter, no longer as staff', (await counts(g)).starters === 3 && (await counts(g)).staff === 0, await counts(g))
  void coach
}
{
  // GC2: a counted guest given a member's puuid does not free a seat, and every tie or untie is checked.
  const { g } = await group()
  await addMany(g, ['starter'], 4)
  const m = await add(g, ['tryout'], { puuid: P(6) })
  const gs = await guest(g, ['starter'])
  check('5 starters, the 5th a guest', (await counts(g)).starters === 5)
  await db.query(`update public.group_guest_players set puuid = $2, puuid_status = 'verified' where id = $1`, [gs, P(6)])
  check('the guest given the tryout member\'s puuid: still 5 starters (the member now plays)', (await counts(g)).starters === 5 && (await counts(g)).tryouts === 0, await counts(g))
  check('… so a 6th starter is still refused', full(await err(() => guest(g, ['starter'])), 'starters'))
  void m
  const { g: g2 } = await group()
  await addMany(g2, ['starter'], 5)
  const s5 = await add(g2, ['tryout'], { puuid: P(7) })
  const gt = await guest(g2, ['sub'], { puuid: P(7) })
  const solo = await guest(g2, ['sub'])
  await db.query(`update public.group_members set roles = '{sub}' where group_id = $1 and user_id = $2`, [g2, s5])
  check('2 subs (the tied pair counts once)', (await counts(g2)).subs === 2, await counts(g2))
  await guardOff(); await db.exec('alter table public.group_guest_players disable trigger group_guest_players_zz_caps_guard')
  await guest(g2, ['sub'])
  await guardOn(); await db.exec('alter table public.group_guest_players enable trigger group_guest_players_zz_caps_guard')
  check('… bench full (3 subs)', (await counts(g2)).subs === 3)
  const e = await err(() => db.query(`update public.group_guest_players set puuid = null, puuid_status = null where id = $1`, [gt]))
  check('untying the guest (puuid cleared) when it would make a 4th sub: refused', e?.message === 'GROUP_FULL', e)
  const e2 = await err(() => db.query(`update public.group_guest_players set puuid_status = 'conflict' where id = $1`, [gt]))
  check('… puuid_status changed: refused too', e2?.message === 'GROUP_FULL', e2)
  check('a proposal set by hand on a lone guest (count goes down): passes', (await err(() => db.query('update public.group_guest_players set merge_candidate_user_id = $2 where id = $1', [solo, s5]))) === null)
  await guest(g2, ['sub'])
  const e3 = await err(() => db.query('update public.group_guest_players set merge_candidate_user_id = null where id = $1', [solo]))
  check('… removing it by hand again when the bench is full: refused', e3?.message === 'GROUP_FULL', e3)
  check('a member\'s Riot ID change (puuid cleared, proposals withdrawn by trigger) is never refused',
    (await err(() => db.query(`update public.group_members set puuid = null, puuid_status = null where group_id = $1 and user_id = $2`, [g2, s5]))) === null)
}

section('Coaching groups: no limit')
{
  const { g } = await group('coaching')
  check('7 starters, 4 subs, 6 staff, 7 tryouts', (await err(async () => {
    await addMany(g, ['starter'], 7); await addMany(g, ['sub'], 4); await addMany(g, ['coach'], 6); await addMany(g, ['tryout'], 7)
  })) === null)
}

section('A group already over its caps: frozen, never broken')
let FROZEN
{
  const { g, owner } = await group()
  FROZEN = { g, owner }
  await guardOff()
  const st = await addMany(g, ['starter'], 7); const sb = await addMany(g, ['sub'], 2)
  await guardOn()
  check('9 players (7 starters, 2 subs)', (await counts(g)).players === 9)
  const s = (await as(owner, () => one('select public.group_caps_status($1) as s', [g]))).s
  check('group_caps_status: the owner sees the group over (players, starters)', JSON.stringify(s.over) === '["players","starters"]', s)
  check('starter to sub (the bench has room): passes', (await err(() => db.query(`update public.group_members set roles = array['sub'] where group_id = $1 and user_id = $2`, [g, st[0]]))) === null)
  check('a new starter: refused', full(await err(() => add(g, ['starter'])), 'players'))
  check('a new sub: refused', (await err(() => add(g, ['sub'])))?.message === 'GROUP_FULL')
  check('sub to starter (starters grow past 5): refused', full(await err(() => db.query(`update public.group_members set roles = array['starter'] where group_id = $1 and user_id = $2`, [g, sb[0]])), 'starters'))
  await db.query(`update public.group_members set roles = array['coach', 'sub'] where group_id = $1 and user_id = $2`, [g, sb[1]])
  check('adding a staff role to a player (staff unchanged): passes', (await counts(g)).staff === 0)
  check('removing a role: passes', (await err(() => db.query(`update public.group_members set roles = array['sub'] where group_id = $1 and user_id = $2`, [g, sb[1]]))) === null)
  check('removing a player: passes', (await err(() => db.query('delete from public.group_members where group_id = $1 and user_id = $2', [g, st[1]]))) === null)
}

section('The last seat')
{
  const { g } = await group()
  await addMany(g, ['starter'], 4)
  check('two additions in one statement on the last seat: refused as a whole', full(await err(async () => {
    const a = await newUser(), b = await newUser()
    await db.query(`insert into public.group_members (group_id, user_id, roles) values ($1, $2, '{starter}'), ($1, $3, '{starter}')`, [g, a, b])
  }), 'starters'))
  check('… the first alone passes', (await err(() => add(g, ['starter']))) === null)
  check('… the second is then refused', full(await err(() => add(g, ['starter'])), 'starters'))
  const def = (await one(`select pg_get_functiondef('private.group_caps_guard()'::regprocedure) as d`)).d
  check('the guard locks the group\'s row before counting', /from public\.groups g where g\.id = new\.group_id for no key update/.test(def))
  // Concurrency, as far as one connection allows: inside a transaction, each path leaves the group's row locked by
  // that transaction (xmax), so a second transaction on the same group waits there until the first ends.
  const lockedByMe = async (fn) => {
    await db.exec('begin')
    try { await fn(); return (await one('select (g.xmax::text)::bigint = (txid_current() % 4294967296) as l from public.groups g where g.id = $1', [g])).l }
    finally { await db.exec('rollback') }
  }
  check('lock: a member added', await lockedByMe(() => add(g, ['sub'])))
  check('lock: a guest added', await lockedByMe(() => guest(g, ['sub'])))
  const any = (await one(`select user_id from public.group_members where group_id = $1 and roles = '{starter}' limit 1`, [g])).user_id
  check('lock: roles changed', await lockedByMe(() => db.query(`update public.group_members set roles = '{sub}' where group_id = $1 and user_id = $2`, [g, any])))
  check('lock: nothing taken for a change that counts nothing (display name)', !(await lockedByMe(() => db.query(`update public.group_members set display_name = 'x' where group_id = $1 and user_id = $2`, [g, any]))))
}

// ════ Every path ═══════════════════════════════════════════════════════════════════════════════════════════════════
section('Every path goes through the rule')
{
  // join_group (group code)
  const { g, owner } = await group()
  await addMany(g, ['starter'], 2); await addMany(g, ['sub'], 3)
  const code = (await as(owner, () => one(`select public.create_group_invite($1, 'player') as c`, [g]))).c
  const joiner = await newUser()
  const e = await err(() => as(joiner, () => db.query('select public.join_group($1)', [code])))
  check('join_group: a 4th sub (bench full) refused', full(e, 'subs'), e)
  check('… nothing joined, the code not used', !(await one('select 1 as x from public.group_members where group_id = $1 and user_id = $2', [g, joiner]))
    && (await one('select uses from public.group_invites where code = $1', [code])).uses === 0)

  // set_roster_roles
  const s5 = await addMany(g, ['starter'], 3)
  const sub = (await one(`select user_id from public.group_members where group_id = $1 and roles = '{sub}' limit 1`, [g])).user_id
  const e2 = await err(() => as(owner, () => db.query(`select public.set_roster_roles($1, $2, null, array['starter'])`, [g, sub])))
  check('set_roster_roles: sub to 6th starter refused', full(e2, 'starters'), e2)
  void s5

  // add_group_guest
  const e3 = await err(() => as(owner, () => db.query(`select public.add_group_guest($1, 'Nyra', 'Nyra', 'EUW', 'EUW1', 'riot_id', null, 'starter')`, [g])))
  check('add_group_guest: a 6th starter guest refused', full(e3, 'players') || full(e3, 'starters'), e3)
  check('add_group_guest: a tryout guest passes (outside the 8)', (await err(() => as(owner, () => db.query(`select public.add_group_guest($1, 'Kai', 'Kai', 'EUW', 'EUW1')`, [g])))) === null)

  // the trial's tryout (trial_candidates gives tryout to its guest): 5 tryouts, then a trial for a 6th is refused
  const { g: gt, owner: ot } = await group()
  await addMany(gt, ['tryout'], 5)
  const hidden = await guest(gt, [])
  const e4 = await err(() => db.query(`insert into public.trial_candidates (group_id, guest_id, display_name, role, status, created_by) values ($1, $2, 'Essai', 'MID', 'trialing', $3)`, [gt, hidden, ot]))
  check('a trial opened for a 6th tryout (guest): refused', full(e4, 'tryouts'), e4)
}
{
  // confirm_guest_merge: the member takes the guest's starter place
  const { g } = await group()
  await addMany(g, ['starter'], 5)
  await add(g, ['tryout'], { puuid: P(2) })
  check('a starter guest tied to a tryout member, as a 6th starter: refused at its insert', full(await err(() => guest(g, ['starter'], { puuid: P(2) })), 'starters'))
  const { g: g2, owner: o2 } = await group()
  await addMany(g2, ['starter'], 4)
  const y = await add(g2, ['tryout'], { puuid: P(3) })
  const gy = await guest(g2, ['starter'], { puuid: P(3) })
  check('confirm_guest_merge with room: passes, still counted once', (await err(() => as(o2, () => db.query('select public.confirm_guest_merge($1, $2)', [gy, y])))) === null
    && (await counts(g2)).starters === 5, await counts(g2))
}
{
  // transfer_group_ownership: the former owner becomes a 9th player
  const { g, owner } = await group()
  const st = await addMany(g, ['starter'], 5); await addMany(g, ['sub'], 3)
  const e = await err(() => as(owner, () => db.query(`select public.transfer_group_ownership($1, $2, 'player')`, [g, st[0]])))
  check('transfer_group_ownership: the former owner as a 9th player refused', full(e, 'players'), e)
  check('… as coach (staff has room): passes, the new owner still counts as a player (T4)',
    (await err(() => as(owner, () => db.query(`select public.transfer_group_ownership($1, $2, 'coach')`, [g, st[0]])))) === null
    && (await counts(g)).players === 8 && (await counts(g)).staff === 1, await counts(g))
}

section('The team link')
async function asAdmin(fn) { return as(ADMIN, fn, { aal: 'aal2' }) }
const create = (name) => asAdmin(() => one('select public.admin_create_team_link($1, 7) as r', [name]))
const roles = async (t) => (await anon(() => one('select public.team_invite_link_roles($1) as r', [sha(t)]))).r
const status = async (t) => (await anon(() => one('select public.invite_link_status($1) as s', [sha(t)]))).s
const claim = async (t, role) => (await service(() => one('select public.claim_group_invite_link($1, $2) as j', [sha(t), role]))).j
const reserve = (j, u) => service(() => db.query('select public.reserve_group_invite_link_user($1, $2)', [j, u]))
const confirm = (u) => db.query('update auth.users set email_confirmed_at = now() where id = $1 and email_confirmed_at is null', [u])
async function signUp(t, role, { confirmed = true } = {}) {
  const j = await claim(t, role)
  if (!j) return null
  const u = await newUser()
  await reserve(j, u)
  if (confirmed) await confirm(u)
  return u
}
const listed = async (g) => (await asAdmin(() => one('select public.admin_team_links() as l'))).l.find((x) => x.groupId === g)
const memberRoles = async (g, u) => (await one('select roles from public.group_members where group_id = $1 and user_id = $2', [g, u]))?.roles ?? null
{
  const { r } = await create('Lien')
  const T = r.token, G = r.groupId
  const coach = await signUp(T, 'coach')
  check('the first coach owns the group and keeps the coach label', JSON.stringify(await memberRoles(G, coach)) === '["owner","coach"]', await memberRoles(G, coach))
  check('… and does not count as staff', (await counts(G)).staff === 0)
  const staff = []
  for (const role of ['coach', 'manager', 'analyst', 'manager', 'coach']) staff.push(await signUp(T, role))
  check('5 more staff join (the owner\'s seat is not one of them)', staff.every(Boolean) && (await counts(G)).staff === 5, await counts(G))
  check('staff full: coach, manager, analyst greyed', (await roles(T)).coach === true && (await roles(T)).analyst === true && (await roles(T)).starter === false)
  check('a 6th staff seat is refused', (await claim(T, 'analyst')) === null)
  for (let i = 0; i < 3; i++) await signUp(T, 'sub')
  check('3 subs: « sub » greyed, « starter » open', (await roles(T)).sub === true && (await roles(T)).starter === false, await roles(T))
  check('a 4th sub seat is refused', (await claim(T, 'sub')) === null)
  for (let i = 0; i < 4; i++) await signUp(T, 'starter')
  const waiting = await signUp(T, 'starter', { confirmed: false })
  check('the 5th starter waits for the confirmation: counted (8 players)', (await counts(G)).players === 8, await counts(G))
  check('every role full: the /invite page says « full »', (await status(T)) === 'full')
  // A group code cannot take the seat promised to the sign-up.
  const owner = coach
  const code = (await as(owner, () => one(`select public.create_group_invite($1, 'player') as c`, [G]))).c
  const intruder = await newUser()
  check('join_group cannot take the waiting seat', full(await err(() => as(intruder, () => db.query('select public.join_group($1)', [code]))), 'players'))
  await confirm(waiting)
  check('the waiting starter binds once confirmed', JSON.stringify(await memberRoles(G, waiting)) === '["starter"]')
  const l = await listed(G)
  check('admin_team_links: caps 8 / 5 / 3 / 5, counts and full', l.caps.players === 8 && l.caps.starters === 5 && l.caps.subs === 3 && l.caps.staff === 5
    && l.counts.players === 8 && l.full.sub === true && JSON.stringify(l.overLimit) === '[]', l)
  // Cyber TA1: the admin moves the owner at 5 staff: the new owner leaves the staff count first.
  check('admin_team_link_set_owner at 5 staff: passes', (await err(() => asAdmin(() => db.query('select public.admin_team_link_set_owner($1, $2)', [G, staff[0]])))) === null)
  check('… the new owner is owner + coach, the former owner back to coach, staff still 5',
    JSON.stringify(await memberRoles(G, staff[0])) === '["owner","coach"]' && JSON.stringify(await memberRoles(G, coach)) === '["coach"]' && (await counts(G)).staff === 5,
    [await memberRoles(G, staff[0]), await memberRoles(G, coach), await counts(G)])
  // GC1: a member who came by a group code (no role picked on the link) keeps their real roles, both ways.
  const code2 = (await as(staff[0], () => one(`select public.create_group_invite($1, 'analyst') as c`, [G]))).c
  void code2
  const viaCode = await newUser()
  // A staff seat freed first: the former owner, a coach, rejoins the staff count.
  await db.query('delete from public.group_members where group_id = $1 and user_id = $2', [G, staff[4]])
  await guardOff()
  await db.query(`insert into public.group_members (group_id, user_id, roles) values ($1, $2, '{coach,starter}')`, [G, viaCode])
  await guardOn()
  check('GC1: a coach-starter who came by code becomes owner + coach + starter (not « sub »)',
    (await err(() => asAdmin(() => db.query('select public.admin_team_link_set_owner($1, $2)', [G, viaCode])))) === null
    && JSON.stringify(await memberRoles(G, viaCode)) === '["owner","coach","starter"]', await memberRoles(G, viaCode))
  check('… the former owner keeps their coach role', JSON.stringify(await memberRoles(G, staff[0])) === '["coach"]', await memberRoles(G, staff[0]))
  check('… and back: owner removed, coach + starter kept',
    (await err(() => asAdmin(() => db.query('select public.admin_team_link_set_owner($1, $2)', [G, staff[0]])))) === null
    && JSON.stringify(await memberRoles(G, viaCode)) === '["coach","starter"]', await memberRoles(G, viaCode))
  // GC4: the identity stays the admin's (no claims cleared), the flag does not outlive the call, and is useless to others.
  const def = (await one(`select pg_get_functiondef('public.admin_team_link_set_owner(uuid,uuid)'::regprocedure) as d`)).d
  check('GC4: set_owner no longer clears the request\'s identity', !/request\.jwt/.test(def))
  check('… the flag is off after the call', (await asAdmin(async () => {
    await db.exec('begin')
    try { await db.query('select public.admin_team_link_set_owner($1, $2)', [G, viaCode]); return (await one(`select coalesce(current_setting('app.owner_handover', true), '') as f`)).f }
    finally { await db.exec('rollback') }
  })) === '')
  // As the database owner with a member's identity (a client has no direct write on roles at all): only B1 decides.
  const e = await err(async () => {
    await db.exec('begin')
    try {
      await db.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [staff[1], JSON.stringify({ sub: staff[1], aal: 'aal2' })])
      await db.query(`select set_config('app.owner_handover', 'on', true)`)
      await db.query(`update public.group_members set roles = '{analyst,tryout}' where group_id = $1 and user_id = $2`, [G, staff[2]])
    } finally { await db.exec('rollback') }
  })
  check('… a member who sets the flag by hand is still refused by Cyber B1 (not an admin with aal2)', /FORBIDDEN/.test(e?.message ?? ''), e)
}
{
  // GI2: the group filled by another path while the seat waited: the confirmation passes, without the group.
  const { r } = await create('Plein')
  const T = r.token, G = r.groupId
  const owner = await signUp(T, 'coach')
  const late = await signUp(T, 'starter', { confirmed: false })
  await guardOff(); await addMany(G, ['starter'], 6); await guardOn()
  check('the address is confirmed even though the group is full', (await err(() => confirm(late))) === null
    && (await one('select email_confirmed_at is not null as c from auth.users where id = $1', [late])).c === true)
  check('… without the group, the seat freed', (await memberRoles(G, late)) === null
    && (await one('select count(*)::int as n from public.group_invite_link_joins where user_id = $1', [late])).n === 0)
  check('admin_team_links shows the team over its caps', JSON.stringify((await listed(G)).overLimit) === '["starters"]', (await listed(G)).overLimit)
  check('GC3: the refused seat is recorded, the admin list counts it', (await one('select count(*)::int as n from private.group_link_refused where user_id = $1 and group_id = $2', [late, G])).n === 1
    && (await listed(G)).refused === 1, (await listed(G)).refused)
  // GC3 option a (11/12): the hourly purge deletes such an account 24 h after its confirmation, with its guards.
  const purge = async (hours) => (await one(`select private.purge_unconfirmed_group_link_accounts(now() + make_interval(hours => $1)) as n`, [hours])).n
  const exists = async (u) => !!(await one('select 1 as x from auth.users where id = $1', [u]))
  const refusedAccount = async () => {
    const u = await newUser()
    await db.query('update auth.users set email_confirmed_at = now() where id = $1', [u])
    await db.query(`insert into private.group_link_refused (user_id, group_id, role) values ($1, $2, 'starter')`, [u, G])
    return u
  }
  const joinedLater = await refusedAccount()
  const { g: elsewhere } = await group()
  await db.query(`insert into public.group_members (group_id, user_id, roles) values ($1, $2, '{sub}')`, [elsewhere, joinedLater])
  const withCode = await refusedAccount()
  await db.query(`insert into private.beta_access (user_id, source) values ($1, 'access_code')`, [withCode])
  const asAdminToo = await refusedAccount()
  await db.query('insert into public.app_admins (user_id) values ($1)', [asAdminToo])
  check('GC3a: before 24 h, nothing refused is deleted', (await purge(23)) === 0 && await exists(late))
  check('GC3a: after 24 h, the refused account is deleted', (await purge(25)) === 1 && !(await exists(late)), await exists(late))
  check('… with its record', (await one('select count(*)::int as n from private.group_link_refused where user_id = $1', [late])).n === 0)
  check('GC3a: kept if it joined a group since (a seat elsewhere)', await exists(joinedLater))
  check('GC3a: kept with a beta access code', await exists(withCode))
  check('GC3a: kept as an app admin', await exists(asAdminToo))
  const waiting = await refusedAccount()
  await db.query(`insert into public.group_invite_link_joins (group_id, user_id, role) values ($1, $2, 'sub')`, [G, waiting])
  check('GC3a: kept while it holds another team-link seat', (await purge(25)) === 0 && await exists(waiting))
  // Final review (1): the team deleted before the purge: the record stays (group_id null), the account still goes.
  const { r: rGone } = await create('Disparue')
  const orphan = await newUser()
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [orphan])
  await db.query(`insert into private.group_link_refused (user_id, group_id, role) values ($1, $2, 'sub')`, [orphan, rGone.groupId])
  await db.query('delete from public.groups where id = $1', [rGone.groupId])
  check('final (1): the team deleted, the record stays with no team', (await one('select group_id from private.group_link_refused where user_id = $1', [orphan]))?.group_id === null)
  check('… and the purge still deletes the account (count 1)', (await purge(25)) === 1 && !(await exists(orphan)))
  // Final review (2): the deletion checks app_admins again and the count is what was really deleted. The race (made
  // admin between the list and the delete) is simulated: the list is made to return an admin account.
  const listDef = (await one(`select pg_get_functiondef('private.group_link_refused_accounts(timestamptz)'::regprocedure) as d`)).d
  await db.exec(`create or replace function private.group_link_refused_accounts(p_now timestamptz default now())
    returns setof uuid language sql stable security definer set search_path = '' as $f$ select '${asAdminToo}'::uuid $f$`)
  let raced
  try { raced = await purge(25) } finally { await db.exec(listDef) }
  check('final (2): an account made admin after the list is kept, and not counted', raced === 0 && await exists(asAdminToo), raced)
  void owner
}

{
  const { r } = await create('Verrou')
  await db.exec('begin')
  let locked
  try {
    await service(() => db.query('select public.claim_group_invite_link($1, $2)', [sha(r.token), 'starter']))
    locked = (await one('select (g.xmax::text)::bigint = (txid_current() % 4294967296) as l from public.groups g where g.id = $1', [r.groupId])).l
  } finally { await db.exec('rollback') }
  check('lock: the team-link claim locks the group\'s row too', locked === true)
}

section('group_caps_status')
{
  const { g, owner } = await group()
  await addMany(g, ['starter'], 5)
  const s = (await as(owner, () => one('select public.group_caps_status($1) as s', [g]))).s
  check('a member reads counts, caps and the full quotas', s.limited === true && s.counts.starters === 5 && s.caps.players === 8 && s.caps.tryouts === 5
    && JSON.stringify(s.full) === '["starters"]' && JSON.stringify(s.over) === '[]', s)
  const out = await newUser()
  check('someone outside the group: FORBIDDEN', /FORBIDDEN/.test((await err(() => as(out, () => db.query('select public.group_caps_status($1)', [g]))))?.message ?? ''))
  check('anon cannot call it', /permission denied/.test((await err(() => anon(() => db.query('select public.group_caps_status($1)', [g]))))?.message ?? ''))
  const { g: gc, owner: oc } = await group('coaching')
  check('a coaching group: limited false', (await as(oc, () => one('select public.group_caps_status($1) as s', [gc]))).s.limited === false)
  check('authenticated cannot call the private counts', /permission denied/.test((await err(() => as(owner, () => db.query('select private.group_counts($1)', [g]))))?.message ?? ''))
}

section('Definer functions pin search_path')
{
  const fns = (await db.query(`select p.proname, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef and n.nspname in ('public', 'private') and p.proname in ('group_counts_with', 'group_counts', 'group_caps_guard',
      'group_caps_status', 'team_link_seats', 'claim_group_invite_link', 'group_link_bind_on_confirm', 'admin_team_link_set_owner', 'admin_team_links')`)).rows
  check('9 definer functions, each with search_path=""', fns.length === 9 && fns.every((f) => (f.proconfig ?? []).includes('search_path=""')), fns)
}

section('Rollbacks')
await db.exec(RB2)
check('rollback 2: the link is back to 7 players and 3 staff', (await one(`select private.team_link_cap('players') as p, private.team_link_cap('staff') as s`)).p === 7)
check('rollback 2: the purge is back to unconfirmed accounts only', !/group_link_refused/.test((await one("select pg_get_functiondef('private.purge_unconfirmed_group_link_accounts(timestamptz)'::regprocedure) as d")).d) && (await one("select to_regclass('private.group_link_refused') as t")).t === null)
await db.exec(RB1)
check('rollback 1: the guards are gone', (await one(`select count(*)::int as n from pg_trigger where tgname in ('group_members_zz_caps_guard', 'group_guest_players_zz_caps_guard')`)).n === 0)
check('… and the functions', (await one(`select to_regprocedure('public.group_caps_status(uuid)') as a, to_regprocedure('private.group_cap(text)') as b`)).a === null)
check('… a 10th player goes in again (no limit, as before)', (await err(() => add(FROZEN.g, ['starter']))) === null)
check('the rollbacks run twice', (await failsMsg(() => db.exec(RB2 + RB1))) === null)
check('the migrations apply again after the rollbacks', (await failsMsg(() => db.exec(MIG1 + MIG2))) === null)

console.log(`\n${passes} PASS, ${failures} FAIL`)
process.exit(failures ? 1 : 0)
