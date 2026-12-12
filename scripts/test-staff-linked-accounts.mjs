#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261222100000_staff_linked_accounts.sql (comptes reliés par le staff, 12/12)
 * and its rollback, on a throw-away Postgres (PGlite) rebuilt from every migration of supabase/migrations. Never
 * connects to production.
 *
 * Usage: node scripts/test-staff-linked-accounts.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261222100000_staff_linked_accounts.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261222100000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { owner: id(1), coach: id(2), manager: id(3), analyst: id(4), player: id(5), player2: id(6), outsider: id(7), other: id(8) }
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
const P = (c) => `${c}`.repeat(30)

await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2), ($3, 'Other', $4)`, [G, U.owner, G2, U.outsider])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, riot_id) values
  ($1, $2, 'owner', 'Owner', null), ($1, $3, 'coach', 'Coach', null), ($1, $4, 'manager', 'Manager', null),
  ($1, $5, 'analyst', 'Analyst', null), ($1, $6, 'player', 'Player', 'Player#EUW'), ($1, $7, 'player', 'Player2', 'P2#EUW'),
  ($8, $9, 'owner', 'Out', null), ($8, $10, 'player', 'Other', 'Other#EUW')`,
[G, U.owner, U.coach, U.manager, U.analyst, U.player, U.player2, G2, U.outsider, U.other])
// Verified mains (written as the service would): player = a, player2 = b, other (another group) = o.
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('a'), U.player])
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('b'), U.player2])
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('o'), U.other])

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
const link = (user, target, game, tag = 'EUW', extra = {}) => as(user,
  `select public.staff_link_account($1, $2, $3, $4, $5, $6, $7) as id`,
  [extra.group ?? G, target.user ?? null, target.guest ?? null, game, tag, extra.platform ?? 'euw1', extra.source ?? 'riot_id'])
const row = async (linkId) => (await db.query(`select * from public.group_staff_linked_accounts where id = $1`, [linkId])).rows[0]

// A guest (trial player) with a verified main g, and one in the other group.
const guest = (await as(U.coach, `select public.add_group_guest($1, 'Trial', 'Trial', 'EUW', 'EUW1', 'riot_id', 'TOP', null) as id`, [G])).rows[0]?.id
await db.query(`update public.group_guest_players set puuid = $1, puuid_status = 'verified' where id = $2`, [P('g'), guest])
const guest2 = (await as(U.outsider, `select public.add_group_guest($1, 'T2', 'T2', 'EUW', 'EUW1', 'riot_id', null, null) as id`, [G2])).rows[0]?.id
check('fixtures: two guests', !!guest && !!guest2)

// ── Who links ────────────────────────────────────────────────────────────────────────────────────────────────────
const l1 = await link(U.coach, { guest }, 'Smurf', 'EUW', { source: 'opgg' })
check('a coach links a Riot ID to a trial player', !l1.error && !!l1.rows[0]?.id, l1.error)
const r1 = await row(l1.rows[0]?.id)
check('it starts unresolved, platform upper-cased, linked_by = the coach', r1?.puuid === null && r1?.puuid_status === null && r1?.platform === 'EUW1' && r1?.linked_by === U.coach)
check('a manager links', !(await link(U.manager, { user: U.player }, 'PlayerAlt')).error)
check('the analyst links (user answer 3)', !(await link(U.analyst, { user: U.player2 }, 'P2Alt')).error)
check('the owner links', !(await link(U.owner, { guest }, 'Smurf2')).error)
check('a player cannot link', /FORBIDDEN/.test((await link(U.player, { user: U.player }, 'Mine')).error ?? ''))
check('an outsider cannot link in the group', /FORBIDDEN/.test((await link(U.outsider, { guest }, 'Nope')).error ?? ''))
check('a guest of another group is not a target', /INVALID_TARGET/.test((await link(U.coach, { guest: guest2 }, 'Nope')).error ?? ''))
check('a user outside the group is not a target', /INVALID_TARGET/.test((await link(U.coach, { user: U.other }, 'Nope')).error ?? ''))
check('two targets at once are refused', /INVALID_TARGET/.test((await link(U.coach, { user: U.player, guest }, 'Nope')).error ?? ''))
check('the same Riot ID twice in the group is DUPLICATE (case, spaces)', /DUPLICATE/.test((await link(U.coach, { user: U.player }, 's murf', 'euw')).error ?? ''))
check('an unknown platform is INVALID', /INVALID/.test((await link(U.coach, { guest }, 'Badplat', 'EUW', { platform: 'XX1' })).error ?? ''))
check('source session is not accepted by staff_link_account', /INVALID/.test((await link(U.coach, { guest }, 'Sess', 'EUW', { source: 'session' })).error ?? ''))

// ── No client write ──────────────────────────────────────────────────────────────────────────────────────────────
check('no direct insert, even for the staff', (await as(U.coach, `insert into public.group_staff_linked_accounts (group_id, target_guest_id, game_name, tag_line, platform) values ($1, $2, 'x', 'x', 'EUW1')`, [G, guest])).error !== null)
const up = await as(U.coach, `update public.group_staff_linked_accounts set puuid = $1, puuid_status = 'verified' where id = $2`, [P('z'), l1.rows[0]?.id])
check('a client cannot write a puuid', up.error !== null || (await row(l1.rows[0]?.id)).puuid === null)
check('no direct delete', (await as(U.coach, `delete from public.group_staff_linked_accounts where id = $1`, [l1.rows[0]?.id])).error !== null || !!(await row(l1.rows[0]?.id)))
check('no direct insert into the refusals', (await as(U.player, `insert into public.staff_linked_account_refusals (group_id, user_id, game_name, tag_line) values ($1, $2, 'x', 'x')`, [G, U.player])).error !== null)

// ── Read ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const readAll = async (u) => (await as(u, `select id from public.group_staff_linked_accounts where group_id = $1`, [G])).rows.length
check('a player of the group reads every link', (await readAll(U.player)) === 4)
check('an outsider reads nothing', (await readAll(U.outsider)) === 0)

// ── The service resolves a puuid (the Edge Function): the guard decides ────────────────────────────────────────────
const resolve = async (linkId, puuid) => { await db.query(`update public.group_staff_linked_accounts set puuid = $1, puuid_status = 'verified' where id = $2`, [puuid, linkId]); return row(linkId) }
check('a free puuid is verified', (await resolve(l1.rows[0]?.id, P('s'))).puuid_status === 'verified')
const lMain = (await link(U.coach, { guest }, 'Stolen')).rows[0]?.id
let rr = await resolve(lMain, P('b'))
check('another member\'s main is a conflict (puuid cleared)', rr.puuid === null && rr.puuid_status === 'conflict')
const lOther = (await link(U.coach, { guest }, 'Elsewhere')).rows[0]?.id
rr = await resolve(lOther, P('o'))
check('a main in ANOTHER group is a conflict too (main wins)', rr.puuid === null && rr.puuid_status === 'conflict')
const lGuest = (await link(U.coach, { user: U.player }, 'GuestMain')).rows[0]?.id
rr = await resolve(lGuest, P('g'))
check('another guest\'s main is a conflict', rr.puuid === null && rr.puuid_status === 'conflict')
await db.query(`insert into public.member_riot_accounts (user_id, game_name, tag_line, platform, puuid, puuid_status) values ($1, 'OtherAlt', 'EUW', 'EUW1', $2, 'verified')`, [U.other, P('m')])
const lMra = (await link(U.coach, { guest }, 'TheirAlt')).rows[0]?.id
rr = await resolve(lMra, P('m'))
check('another user\'s verified linked account is a conflict', rr.puuid === null && rr.puuid_status === 'conflict')
const lDup = (await link(U.coach, { user: U.player2 }, 'Again')).rows[0]?.id
let dupErr = null
try { await db.query(`update public.group_staff_linked_accounts set puuid = $1, puuid_status = 'verified' where id = $2`, [P('s'), lDup]) } catch (e) { dupErr = e.message }
check('one player per puuid in the group (unique)', /unique|duplicate/i.test(dupErr ?? ''), dupErr)

// ── Main wins the other way ─────────────────────────────────────────────────────────────────────────────────────
const lLater = (await link(U.coach, { guest }, 'Later')).rows[0]?.id
await resolve(lLater, P('l'))
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('l'), U.manager])
rr = await row(lLater)
check('a member verifying that account as their main releases the staff link', rr.puuid === null && rr.puuid_status === 'conflict')

// ── Sessions ─────────────────────────────────────────────────────────────────────────────────────────────────────
const S = '20000000-0000-0000-0000-000000000001'
const S2 = '20000000-0000-0000-0000-000000000002'
await db.query(`insert into public.team_sessions (id, group_id) values ($1, $2), ($3, $4)`, [S, G, S2, G2])
const match = (parts) => JSON.stringify({ metadata: { matchId: 'EUW1_123' }, info: { platformId: 'EUW1', participants: parts } })
const part = (puuid, name, teamId = 100) => ({ puuid, riotIdGameName: name, riotIdTagline: 'EUW', teamId })
const SG = (await db.query(`insert into public.team_session_games (session_id, match_id, status, match_json) values ($1, 'EUW1_123', 'fetched', $2::jsonb) returning id`,
  [S, match([part(P('f'), 'freedom1021'), part(P('a'), 'Player'), part(P('k'), 'Kestrel', 200)])])).rows[0].id
const SGo = (await db.query(`insert into public.team_session_games (session_id, match_id, status, match_json) values ($1, 'EUW1_9', 'fetched', $2::jsonb) returning id`,
  [S2, match([part(P('x'), 'Foreign')])])).rows[0].id
const sess = (user, target, game, puuid, group = G) => as(user, `select * from public.staff_link_session_account($1, $2, $3, $4, $5)`, [group, target.user ?? null, target.guest ?? null, game, puuid])
const s1 = await sess(U.coach, { guest }, SG, P('f'))
check('a coach links an unknown account from a session game (verified at once)', !s1.error && s1.rows[0]?.puuid_status === 'verified', s1.error)
const sr = await row(s1.rows[0]?.id)
check('the Riot ID and platform come from the stored match, source session', sr?.game_name === 'freedom1021' && sr?.tag_line === 'EUW' && sr?.platform === 'EUW1' && sr?.source === 'session' && sr?.source_session_id === S)
check('a puuid that did not play that game is NOT_IN_GAME', /NOT_IN_GAME/.test((await sess(U.coach, { guest }, SG, P('q'))).error ?? ''))
check('a game of another group is NOT_FOUND', /NOT_FOUND/.test((await sess(U.coach, { guest }, SGo, P('x'))).error ?? ''))
check('a player cannot link from a session', /FORBIDDEN/.test((await sess(U.player, { user: U.player }, SG, P('k'))).error ?? ''))
check('a target who played that game on another account is SAME_GAME', /SAME_GAME/.test((await sess(U.coach, { user: U.player }, SG, P('k'))).error ?? ''))
check('the same account twice is DUPLICATE', /DUPLICATE/.test((await sess(U.coach, { user: U.player2 }, SG, P('f'))).error ?? ''))
check('a bad puuid is INVALID', /INVALID/.test((await sess(U.coach, { guest }, SG, 'x')).error ?? ''))

// ── Unlink ───────────────────────────────────────────────────────────────────────────────────────────────────────
check('a player cannot unlink', /FORBIDDEN/.test((await as(U.player, `select public.staff_unlink_account($1)`, [s1.rows[0]?.id])).error ?? ''))
check('an outsider gets NOT_FOUND', /NOT_FOUND/.test((await as(U.outsider, `select public.staff_unlink_account($1)`, [s1.rows[0]?.id])).error ?? ''))
check('the analyst unlinks', !(await as(U.analyst, `select public.staff_unlink_account($1)`, [s1.rows[0]?.id])).error && !(await row(s1.rows[0]?.id)))

// ── The confirmed player refuses (user answer 1) ───────────────────────────────────────────────────────────────────
const toPlayer = (await sess(U.coach, { user: U.player2 }, SG, P('k'))).rows[0]?.id
check('fixture: an account linked to player2 from the session', !!toPlayer)
check('another player cannot refuse it', /NOT_FOUND/.test((await as(U.player, `select public.refuse_staff_linked_account($1)`, [toPlayer])).error ?? ''))
check('the staff cannot refuse in the player\'s place', /NOT_FOUND/.test((await as(U.coach, `select public.refuse_staff_linked_account($1)`, [toPlayer])).error ?? ''))
const ref = await as(U.player2, `select public.refuse_staff_linked_account($1)`, [toPlayer])
check('the player refuses: the link is gone', !ref.error && !(await row(toPlayer)), ref.error)
check('the refusal is kept (trace of the block)', (await db.query(`select 1 from public.staff_linked_account_refusals where user_id = $1 and puuid = $2`, [U.player2, P('k')])).rows.length === 1)
check('the staff cannot link it to that player again from the session', /REFUSED/.test((await sess(U.coach, { user: U.player2 }, SG, P('k'))).error ?? ''))
check('nor by Riot ID', /REFUSED/.test((await link(U.coach, { user: U.player2 }, 'kestrel', 'euw')).error ?? ''))
check('it can still be linked to another player', !(await sess(U.coach, { guest }, SG, P('k'))).error)
const lRes = (await link(U.coach, { user: U.player2 }, 'Renamed')).rows[0]?.id
rr = await resolve(lRes, P('k'))
check('a renamed Riot ID resolving to the refused puuid is refused too', rr?.puuid === null && rr?.puuid_status === 'refused')
const refusalsBy = async (u) => (await as(u, `select id from public.staff_linked_account_refusals where group_id = $1`, [G])).rows.length
check('the player reads their refusal', (await refusalsBy(U.player2)) === 1)
check('the staff reads it', (await refusalsBy(U.coach)) === 1)
check('another player does not', (await refusalsBy(U.player)) === 0)

// ── Cyber 12/12 · SL-1: a guest's main verified later releases a staff link of that puuid ──────────────────────────
const lH = (await link(U.coach, { user: U.player2 }, 'LaterGuest')).rows[0]?.id
rr = await resolve(lH, P('h'))
check('fixture: P(h) linked to player2', rr?.puuid_status === 'verified')
const g3 = (await as(U.coach, `select public.add_group_guest($1, 'G3', 'G3', 'EUW', 'EUW1', 'riot_id', null, null) as id`, [G])).rows[0]?.id
await db.query(`update public.group_guest_players set puuid = $1, puuid_status = 'verified' where id = $2`, [P('h'), g3])
rr = await row(lH)
check('SL-1: the guest main verified releases the staff link (no double count)', rr.puuid === null && rr.puuid_status === 'conflict')

// ── SL-2: the DevAdmin guard on the new tables ─────────────────────────────────────────────────────────────────────
const guarded = (await db.query(`select c.relname from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgname = 'devadmin_guard' and c.relname in ('group_staff_linked_accounts', 'staff_linked_account_refusals')`)).rows.length
check('SL-2: both tables carry the DevAdmin guard', guarded === 2)

// ── SL-3 (1): a refusal holds on the puuid, even made before the account was resolved ─────────────────────────────
const lU = (await link(U.coach, { user: U.player2 }, 'Unresolved')).rows[0]?.id
check('fixture: an unresolved link to player2', (await row(lU))?.puuid === null)
check('player2 refuses it before it is resolved', !(await as(U.player2, `select public.refuse_staff_linked_account($1)`, [lU])).error)
const refU = (await db.query(`select id, puuid, platform from public.staff_linked_account_refusals where user_id = $1 and game_name = 'Unresolved'`, [U.player2])).rows[0]
check('the refusal keeps the Riot ID and platform, no puuid yet', refU && refU.puuid === null && refU.platform === 'EUW1')
const lKeep = (await link(U.coach, { user: U.player2 }, 'OtherName')).rows[0]?.id
await resolve(lKeep, P('r'))
// The Edge Function resolves the refusal (service role): the refusal now holds on P(r).
await db.query(`update public.staff_linked_account_refusals set puuid = $1 where id = $2`, [P('r'), refU.id])
rr = await row(lKeep)
check('SL-3: once the refusal knows its puuid, a link of that puuid under another Riot ID is refused', rr.puuid === null && rr.puuid_status === 'refused')
const lRenamed = (await link(U.coach, { user: U.player2 }, 'RenamedAgain')).rows[0]?.id
rr = await resolve(lRenamed, P('r'))
check('SL-3: a new Riot ID resolving to the refused puuid is refused', rr.puuid === null && rr.puuid_status === 'refused')
// A refusal still unresolved gets its puuid when a link of the SAME Riot ID resolves.
const lV = (await link(U.coach, { user: U.player2 }, 'Vague')).rows[0]?.id
await as(U.player2, `select public.refuse_staff_linked_account($1)`, [lV])
await db.query(`delete from public.staff_linked_account_refusals where user_id = $1 and game_name = 'Vague' and false`, [U.player2])
const lV2 = (await db.query(`insert into public.group_staff_linked_accounts (group_id, target_user_id, game_name, tag_line, platform, linked_by) values ($1, $2, 'vague', 'euw', 'EUW1', $3) returning id`, [G, U.player2, U.coach])).rows[0].id
rr = await resolve(lV2, P('v'))
check('SL-3: the same Riot ID resolving is refused', rr.puuid === null && rr.puuid_status === 'refused')
check('SL-3: and the unresolved refusal is now on its puuid', (await db.query(`select puuid from public.staff_linked_account_refusals where user_id = $1 and game_name = 'Vague'`, [U.player2])).rows[0]?.puuid === P('v'))

// ── SL-3 (2): the links of a guest merged into a member move to the member ────────────────────────────────────────
const gm = (await as(U.coach, `select public.add_group_guest($1, 'Merged', 'Merged', 'EUW', 'EUW1', 'riot_id', null, null) as id`, [G])).rows[0]?.id
const lM = (await link(U.coach, { guest: gm }, 'MergedSmurf')).rows[0]?.id
await resolve(lM, P('q'))
const lMr = (await link(U.coach, { guest: gm }, 'MergedRefused')).rows[0]?.id
await resolve(lMr, P('v'))
await db.query(`update public.group_guest_players set merged_user_id = $1 where id = $2`, [U.player2, gm])
rr = await row(lM)
check('SL-3: a merged guest\'s link moves to the member', rr.target_user_id === U.player2 && rr.target_guest_id === null && rr.puuid === P('q') && rr.puuid_status === 'verified')
rr = await row(lMr)
check('SL-3: the member\'s refusals apply to what moves (P(v) refused by player2)', rr.target_user_id === U.player2 && rr.puuid === null && rr.puuid_status === 'refused')

// ── The player is told (the Chief's decision 12/12): notification 'staff_account_linked' ─────────────────────────
const notes = async (u) => (await db.query(`select data, link from public.notifications where user_id = $1 and type = 'staff_account_linked' order by created_at`, [u])).rows
const before = (await notes(U.player2)).length
check('earlier verified links to player2 notified them', before > 0)
const nLink = (await link(U.coach, { user: U.player2 }, 'NotifyMe')).rows[0]?.id
check('an unresolved link does not notify yet', (await notes(U.player2)).length === before)
await resolve(nLink, P('y'))
const after = await notes(U.player2)
check('once verified, the player is notified, with a link to their accounts', after.length === before + 1 && after.at(-1).link === '/settings?section=comptes')
check('the notification names the account, the group and who linked it', after.at(-1).data.gameName === 'NotifyMe' && after.at(-1).data.groupName === 'Team' && after.at(-1).data.byName === 'Coach' && after.at(-1).data.linkId === nLink)
await db.query(`update public.group_staff_linked_accounts set updated_at = now() where id = $1`, [nLink])
check('no second notification for the same verified link', (await notes(U.player2)).length === before + 1)
await db.query(`insert into public.notification_prefs (user_id, muted_types) values ($1, array['staff_account_linked']) on conflict (user_id) do update set muted_types = excluded.muted_types`, [U.player2])
const mLink = (await link(U.coach, { user: U.player2 }, 'MutedOne')).rows[0]?.id
await resolve(mLink, P('u'))
check('muted in the preferences: no notification', (await notes(U.player2)).length === before + 1)
await db.query(`delete from public.notification_prefs where user_id = $1`, [U.player2])
const loops = (await notes(U.player2)).length
await as(U.coach, `select public.staff_unlink_account($1)`, [nLink])
const nAgain = (await link(U.coach, { user: U.player2 }, 'notifyme')).rows[0]?.id
await resolve(nAgain, P('y'))
check('N-1: unlink and link again within 24 h does not notify again', (await notes(U.player2)).length === loops)
const selfLink = (await link(U.coach, { user: U.coach }, 'CoachSmurf')).rows[0]?.id
await resolve(selfLink, P('c'))
check('the staff member linking their own account is not notified', (await notes(U.coach)).length === 0)

// ── Limits and leaving ───────────────────────────────────────────────────────────────────────────────────────────
let limitHit = false
for (let i = 0; i < 12; i++) { const r = await link(U.coach, { user: U.player }, `Many${i}`); if (/LIMIT/.test(r.error ?? '')) { limitHit = true; break } }
check('10 links per player at most (LIMIT)', limitHit)
await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G, U.player])
check('a member who leaves takes the links made to them', (await db.query(`select 1 from public.group_staff_linked_accounts where target_user_id = $1`, [U.player])).rows.length === 0)
check('verifying a main after that still works', await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('n'), U.coach]).then(() => true, () => false))

// ── Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
err = null
try { await db.exec(rollback); await db.exec(rollback) } catch (e) { err = e.message }
check('rollback applies twice', err === null, err)
check('rollback restores the notification types (no staff_account_linked)', !/staff_account_linked/.test((await db.query(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'notifications_type_check'`)).rows[0]?.d ?? ''))
check('rollback removes the tables', (await db.query(`select to_regclass('public.group_staff_linked_accounts') as t, to_regclass('public.staff_linked_account_refusals') as r`)).rows[0].t === null)
check('member verification still works after the rollback', await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2`, [P('w'), U.coach]).then(() => true, () => false))
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies again after the rollback', err === null, err)

console.log(failures ? `\n${failures} FAILED` : '\nall passed')
process.exit(failures ? 1 : 0)
