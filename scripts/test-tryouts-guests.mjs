#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261129200000_tryouts_guests_lineup.sql (tryouts, guest players,
 * starters / subs, team stats selection) and its rollback, on a throw-away Postgres (PGlite 0.3, PostgreSQL 17)
 * rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-tryouts-guests.mjs <folder where @electric-sql/pglite is installed>
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const MIGRATION = '20261129200000_tryouts_guests_lineup.sql'
const migration = readFileSync(join(migDir, MIGRATION), 'utf-8')
const rollback = readFileSync(join(repo, 'supabase/rollback/20261129200000_rollback.sql'), 'utf-8')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${detail}`}`)
  if (!ok) failures++
}

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < MIGRATION))

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = { owner: id(1), coach: id(2), manager: id(3), analyst: id(4), player: id(5), joiner: id(6), outsider: id(7), player2: id(8) }
const G = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
const PUUID = (c) => `${c}`.repeat(30)

await db.query(`insert into auth.users (id) select unnest($1::uuid[])`, [Object.values(U)])
await db.query(`insert into public.groups (id, name, created_by) values ($1, 'Team', $2), ($3, 'Other', $4)`, [G, U.owner, G2, U.outsider])
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, riot_id) values
  ($1, $2, 'owner', 'Owner', null), ($1, $3, 'coach', 'Coach', null), ($1, $4, 'manager', 'Manager', null),
  ($1, $5, 'analyst', 'Analyst', null), ($1, $6, 'player', 'Player', 'Player#EUW'), ($1, $9, 'player', 'Player2', 'P2#EUW'),
  ($7, $8, 'owner', 'Out', null)`, [G, U.owner, U.coach, U.manager, U.analyst, U.player, G2, U.outsider, U.player2])

let err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration applies', err === null, err)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('migration is re-runnable', err === null, err)

/** Runs as a signed-in user (role authenticated, auth.uid() = user). Returns { rows, error }. */
async function as(user, sql, params = []) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { const r = await db.query(sql, params); return { rows: r.rows, error: null } } catch (e) { return { rows: [], error: e.message } } finally {
    await db.exec('reset role')
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const addGuest = (user, game, tag = 'EUW', extra = {}) => as(user,
  `select public.add_group_guest($1, $2, $3, $4, $5, $6, $7, $8) as id`,
  [extra.group ?? G, extra.display ?? null, game, tag, extra.platform ?? 'EUW1', extra.source ?? 'riot_id', extra.lane ?? null, extra.lineup ?? null])

// ── Guests ───────────────────────────────────────────────────────────────────────────────────────────────────────
const g1 = await addGuest(U.coach, 'Tryout', 'EUW', { lane: 'MID', source: 'opgg' })
check('a coach adds a guest', !g1.error && !!g1.rows[0]?.id, g1.error)
const guestId = g1.rows[0]?.id
check('a manager adds a guest', !(await addGuest(U.manager, 'Second')).error)
check('the owner adds a guest', !(await addGuest(U.owner, 'Third', 'KR1', { platform: 'kr' })).error)
check('the platform is upper-cased', (await db.query(`select platform from public.group_guest_players where game_name = 'Third'`)).rows[0]?.platform === 'KR')
check('an analyst cannot add a guest', /FORBIDDEN/.test((await addGuest(U.analyst, 'Nope')).error ?? ''))
check('a player cannot add a guest', /FORBIDDEN/.test((await addGuest(U.player, 'Nope')).error ?? ''))
check('an outsider cannot add a guest to the group', /FORBIDDEN/.test((await addGuest(U.outsider, 'Nope')).error ?? ''))
check('the same Riot ID twice is DUPLICATE (case ignored)', /DUPLICATE/.test((await addGuest(U.coach, 'tryout', 'euw')).error ?? ''))
check('an unknown platform is INVALID', /INVALID/.test((await addGuest(U.coach, 'Badplat', 'EUW', { platform: 'XX1' })).error ?? ''))
check('a bad lineup is INVALID', /INVALID/.test((await addGuest(U.coach, 'Badline', 'EUW', { lineup: 'bench' })).error ?? ''))

const direct = await as(U.coach, `insert into public.group_guest_players (group_id, display_name, game_name, tag_line, platform) values ($1, 'x', 'x', 'x', 'EUW1')`, [G])
check('no direct insert into group_guest_players, even for the staff', direct.error !== null)
const puuidWrite = await as(U.coach, `update public.group_guest_players set puuid = $1 where id = $2`, [PUUID('a'), guestId])
check('a client cannot write a guest puuid', puuidWrite.error !== null || (await db.query('select puuid from public.group_guest_players where id = $1', [guestId])).rows[0].puuid === null)

check('every member of the group reads the guests (roster)', (await as(U.player, 'select id from public.group_guest_players')).rows.length === 3)
check('an outsider reads none', (await as(U.outsider, 'select id from public.group_guest_players')).rows.length === 0)

// The Edge Function (service role) writes the puuid.
await db.query(`update public.group_guest_players set puuid = $1, puuid_status = 'verified' where id = $2`, [PUUID('t'), guestId])
const upd = await as(U.coach, `select public.update_group_guest($1, $2::jsonb)`, [guestId, JSON.stringify({ lineup: 'sub', lane: null })])
check('update_group_guest changes lineup and clears lane', !upd.error && (await db.query('select lineup, lane, puuid from public.group_guest_players where id = $1', [guestId])).rows[0].lineup === 'sub', upd.error)
check('a lineup change keeps the puuid', (await db.query('select puuid from public.group_guest_players where id = $1', [guestId])).rows[0].puuid === PUUID('t'))
check('a player cannot update a guest', /FORBIDDEN/.test((await as(U.player, `select public.update_group_guest($1, '{"lineup":"starter"}'::jsonb)`, [guestId])).error ?? ''))
check('an outsider gets NOT_FOUND (existence not revealed)', /NOT_FOUND/.test((await as(U.outsider, `select public.update_group_guest($1, '{"lineup":"starter"}'::jsonb)`, [guestId])).error ?? ''))
await as(U.coach, `select public.update_group_guest($1, '{"tag_line":"EUW2"}'::jsonb)`, [guestId])
check('a new tag clears the puuid until it is resolved again', (await db.query('select puuid, puuid_status from public.group_guest_players where id = $1', [guestId])).rows[0].puuid === null)
await as(U.coach, `select public.update_group_guest($1, '{"tag_line":"EUW"}'::jsonb)`, [guestId])
await db.query(`update public.group_guest_players set puuid = $1, puuid_status = 'verified' where id = $2`, [PUUID('t'), guestId])

// ── Lineup of members ──────────────────────────────────────────────────────────────────────────────────────────────
check('a manager sets a member as starter', !(await as(U.manager, `select public.set_member_lineup($1, $2, 'starter')`, [G, U.player])).error)
check('the lineup is stored', (await db.query('select lineup from public.group_members where user_id = $1 and group_id = $2', [U.player, G])).rows[0].lineup === 'starter')
check('a player cannot set a lineup', /FORBIDDEN/.test((await as(U.player, `select public.set_member_lineup($1, $2, 'sub')`, [G, U.player])).error ?? ''))
check('a player cannot write their lineup directly', (await as(U.player, `update public.group_members set lineup = 'starter' where user_id = $1`, [U.player])).error !== null)
check('an unknown member is NOT_FOUND', /NOT_FOUND/.test((await as(U.coach, `select public.set_member_lineup($1, $2, 'sub')`, [G, U.outsider])).error ?? ''))

// ── Games found with the team ──────────────────────────────────────────────────────────────────────────────────────
const game = (over = {}) => ({ guest_id: guestId, match_id: 'EUW1_7000000001', queue_id: 440, played_at: '2026-11-28T20:00:00Z', win: true, teammates: 3, ...over })
const rec = await as(U.coach, 'select public.record_guest_games($1, $2::jsonb) as n', [G, JSON.stringify([game(), game({ match_id: 'EUW1_7000000002', win: false })])])
check('the staff records games found', !rec.error && rec.rows[0]?.n === 2, rec.error ?? JSON.stringify(rec.rows))
check('a game already recorded is not counted again', (await as(U.coach, 'select public.record_guest_games($1, $2::jsonb) as n', [G, JSON.stringify([game()])])).rows[0]?.n === 0)
check('a player cannot record games', /FORBIDDEN/.test((await as(U.player, 'select public.record_guest_games($1, $2::jsonb)', [G, JSON.stringify([game({ match_id: 'EUW1_1' })])])).error ?? ''))
check('a guest of another group is NOT_FOUND', /NOT_FOUND/.test((await as(U.outsider, 'select public.record_guest_games($1, $2::jsonb)', [G2, JSON.stringify([game({ match_id: 'EUW1_9' })])])).error ?? ''))
check('a bad match id is INVALID', /INVALID/.test((await as(U.coach, 'select public.record_guest_games($1, $2::jsonb)', [G, JSON.stringify([game({ match_id: 'nope' })])])).error ?? ''))
check('a bad guest id is NOT_FOUND or INVALID', /INVALID|NOT_FOUND/.test((await as(U.coach, 'select public.record_guest_games($1, $2::jsonb)', [G, JSON.stringify([game({ guest_id: 'x' })])])).error ?? ''))
check('more than 200 games at once is INVALID', /INVALID/.test((await as(U.coach, 'select public.record_guest_games($1, $2::jsonb)', [G, JSON.stringify(Array.from({ length: 201 }, (_, i) => game({ match_id: `EUW1_${i}` })))])).error ?? ''))
check('members read the games', (await as(U.player, 'select match_id from public.group_guest_games')).rows.length === 2)
check('no direct insert into group_guest_games', (await as(U.coach, `insert into public.group_guest_games (guest_id, group_id, match_id, teammates) values ($1, $2, 'EUW1_5', 2)`, [guestId, G])).error !== null)

// ── Trials ───────────────────────────────────────────────────────────────────────────────────────────────────────
const cand = await as(U.manager, `insert into public.trial_candidates (group_id, display_name, role, status, guest_id) values ($1, 'Tryout', 'MID', 'invited', $2) returning id`, [G, guestId])
check('a manager creates an invited candidate linked to the guest', !cand.error && !!cand.rows[0]?.id, cand.error)
const candId = cand.rows[0]?.id
check('one trial file per guest', (await as(U.coach, `insert into public.trial_candidates (group_id, display_name, role, guest_id) values ($1, 'Dup', 'MID', $2)`, [G, guestId])).error !== null)
const otherGuest = (await addGuest(U.outsider, 'Elsewhere', 'EUW', { group: G2 })).rows[0]?.id
check('a guest of another group cannot be linked', (await as(U.coach, `insert into public.trial_candidates (group_id, display_name, role, guest_id) values ($1, 'X', 'TOP', $2)`, [G, otherGuest])).error !== null)
check('an analyst reads the trials', (await as(U.analyst, 'select id from public.trial_candidates')).rows.length === 1)
check('an analyst cannot create a candidate', (await as(U.analyst, `insert into public.trial_candidates (group_id, display_name, role) values ($1, 'A', 'TOP')`, [G])).error !== null)
const analystUpd = await as(U.analyst, `update public.trial_candidates set notes = 'x' where id = $1 returning id`, [candId])
check('an analyst cannot update a candidate', analystUpd.error !== null || analystUpd.rows.length === 0)
check('a player reads no trial', (await as(U.player, 'select id from public.trial_candidates')).rows.length === 0)
check('an analyst cannot add an evaluation', (await as(U.analyst, `insert into public.trial_evaluations (candidate_id, criterion, score) values ($1, 'Macro', 4)`, [candId])).error !== null)
check('a coach adds an evaluation', !(await as(U.coach, `insert into public.trial_evaluations (candidate_id, criterion, score) values ($1, 'Macro', 4)`, [candId])).error)
check('an analyst reads the evaluation', (await as(U.analyst, 'select id from public.trial_evaluations')).rows.length === 1)
await as(U.coach, `update public.trial_candidates set status = 'kept' where id = $1`, [candId])
check('decided_at is set when the candidate is kept', (await db.query('select decided_at from public.trial_candidates where id = $1', [candId])).rows[0].decided_at !== null)
await as(U.coach, `update public.trial_candidates set status = 'trialing' where id = $1`, [candId])
check('decided_at is cleared when back on trial', (await db.query('select decided_at from public.trial_candidates where id = $1', [candId])).rows[0].decided_at === null)
check('the status check accepts invited and refuses others', (await as(U.coach, `update public.trial_candidates set status = 'bench' where id = $1`, [candId])).error !== null)

// ── Cyber B1: a player declares the guest's Riot ID to take over the guest — refused ─────────────────────────────
// The guest is a sub with a trial file. An ordinary player of the group changes their declared Riot ID to the
// guest's one (a column members may update), then verify-member-puuid (service role) resolves it to the same puuid.
await db.query(`update public.group_guest_players set lineup = 'starter' where id = $1`, [guestId])
check('B1 setup: a player may change their declared Riot ID', !(await as(U.player2, `update public.group_members set riot_id = 'Tryout#EUW' where user_id = $1 and group_id = $2`, [U.player2, G])).error)
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3`, [PUUID('t'), U.player2, G])
const afterAttack = (await db.query('select merged_user_id, merge_candidate_user_id from public.group_guest_players where id = $1', [guestId])).rows[0]
check('B1: the declared Riot ID does NOT merge the guest', afterAttack.merged_user_id === null, JSON.stringify(afterAttack))
check('B1: it only shows as a merge proposal', afterAttack.merge_candidate_user_id === U.player2, JSON.stringify(afterAttack))
check('B1: the player does not take the guest\'s lineup', (await db.query('select lineup from public.group_members where user_id = $1 and group_id = $2', [U.player2, G])).rows[0].lineup === null)
check('B1: the trial file keeps no account', (await db.query('select user_id from public.trial_candidates where id = $1', [candId])).rows[0].user_id === null)
check('B1: the player cannot confirm the merge themself', /FORBIDDEN/.test((await as(U.player2, 'select public.confirm_guest_merge($1, $2)', [guestId, U.player2])).error ?? ''))
check('B1: an analyst cannot confirm it either', /FORBIDDEN/.test((await as(U.analyst, 'select public.confirm_guest_merge($1, $2)', [guestId, U.player2])).error ?? ''))
check('B1: the player cannot write the merge columns directly', (await as(U.player2, 'update public.group_guest_players set merged_user_id = $1 where id = $2', [U.player2, guestId])).error !== null
  || (await db.query('select merged_user_id from public.group_guest_players where id = $1', [guestId])).rows[0].merged_user_id === null)
check('B1: the guest still takes games found', (await as(U.coach, 'select public.record_guest_games($1, $2::jsonb) as n', [G, JSON.stringify([game({ match_id: 'EUW1_7000000005' })])])).rows[0]?.n === 1)
// The player gives up the Riot ID: the proposal is withdrawn.
await as(U.player2, `update public.group_members set riot_id = 'P2#EUW' where user_id = $1 and group_id = $2`, [U.player2, G])
check('B1: the proposal goes away when the member changes their Riot ID', (await db.query('select merge_candidate_user_id from public.group_guest_players where id = $1', [guestId])).rows[0].merge_candidate_user_id === null)

// ── Merge confirmed by the staff ──────────────────────────────────────────────────────────────────────────────────
await db.query(`insert into public.group_members (group_id, user_id, role, display_name, riot_id) values ($1, $2, 'player', 'Joiner', 'Tryout#EUW')`, [G, U.joiner])
check('a staff merge with a member who does not hold the guest puuid is NOT_MATCHING', /NOT_MATCHING/.test((await as(U.coach, 'select public.confirm_guest_merge($1, $2)', [guestId, U.joiner])).error ?? ''))
await db.query(`update public.group_members set puuid = $1, puuid_status = 'verified' where user_id = $2 and group_id = $3`, [PUUID('t'), U.joiner, G])
check('the joiner\'s verified puuid makes a proposal, not a merge', (await db.query('select merged_user_id, merge_candidate_user_id from public.group_guest_players where id = $1', [guestId])).rows[0].merge_candidate_user_id === U.joiner)
check('a staff merge into an outsider is NOT_FOUND', /NOT_FOUND/.test((await as(U.coach, 'select public.confirm_guest_merge($1, $2)', [guestId, U.outsider])).error ?? ''))
check('an outsider cannot confirm (NOT_FOUND, existence not revealed)', /NOT_FOUND/.test((await as(U.outsider, 'select public.confirm_guest_merge($1, $2)', [guestId, U.joiner])).error ?? ''))
const conf = await as(U.manager, 'select public.confirm_guest_merge($1, $2)', [guestId, U.joiner])
check('a manager confirms the merge', !conf.error, conf.error)
const merged = (await db.query('select merged_user_id, merged_at, merged_by, merge_candidate_user_id from public.group_guest_players where id = $1', [guestId])).rows[0]
check('the guest is merged, with who confirmed it', merged.merged_user_id === U.joiner && merged.merged_at !== null && merged.merged_by === U.manager && merged.merge_candidate_user_id === null, JSON.stringify(merged))
check('the member takes the guest\'s lineup', (await db.query('select lineup from public.group_members where user_id = $1 and group_id = $2', [U.joiner, G])).rows[0].lineup === 'starter')
check('the trial file gets the account', (await db.query('select user_id from public.trial_candidates where id = $1', [candId])).rows[0].user_id === U.joiner)
check('the games found stay attached', (await db.query('select count(*)::int as n from public.group_guest_games where guest_id = $1', [guestId])).rows[0].n === 3)
check('a merged guest takes no new game', /NOT_FOUND/.test((await as(U.coach, 'select public.record_guest_games($1, $2::jsonb)', [G, JSON.stringify([game({ match_id: 'EUW1_7000000003' })])])).error ?? ''))
check('a second merge is ALREADY_MERGED', /ALREADY_MERGED/.test((await as(U.coach, 'select public.confirm_guest_merge($1, $2)', [guestId, U.joiner])).error ?? ''))

// ── Undo ──────────────────────────────────────────────────────────────────────────────────────────────────────────
check('a player cannot undo a merge', /FORBIDDEN/.test((await as(U.player, 'select public.undo_guest_merge($1)', [guestId])).error ?? ''))
check('a coach undoes the merge', !(await as(U.coach, 'select public.undo_guest_merge($1)', [guestId])).error)
check('the guest is back in the roster', (await db.query('select merged_user_id from public.group_guest_players where id = $1', [guestId])).rows[0].merged_user_id === null)
check('the lineup taken is put back', (await db.query('select lineup from public.group_members where user_id = $1 and group_id = $2', [U.joiner, G])).rows[0].lineup === null)
check('the trial account set by the merge is put back', (await db.query('select user_id from public.trial_candidates where id = $1', [candId])).rows[0].user_id === null)
check('undo twice is NOT_MERGED', /NOT_MERGED/.test((await as(U.coach, 'select public.undo_guest_merge($1)', [guestId])).error ?? ''))
check('the merge can be confirmed again', !(await as(U.coach, 'select public.confirm_guest_merge($1, $2)', [guestId, U.joiner])).error)

// ── Team stats selection ───────────────────────────────────────────────────────────────────────────────────────────
check('a member saves their selection', !(await as(U.player, `insert into public.team_stats_selection (group_id, player_keys) values ($1, array['a','b'])`, [G])).error)
check('another member does not see it', (await as(U.player2, 'select * from public.team_stats_selection')).rows.length === 0)
check('nobody writes it for someone else', (await as(U.player2, `insert into public.team_stats_selection (group_id, user_id, player_keys) values ($1, $2, array['x'])`, [G, U.player])).error !== null)
check('an outsider cannot save one for the group', (await as(U.outsider, `insert into public.team_stats_selection (group_id, player_keys) values ($1, array['x'])`, [G])).error !== null)
check('more than 30 keys is refused', (await as(U.player2, `insert into public.team_stats_selection (group_id, player_keys) values ($1, array_fill('k'::text, array[31]))`, [G])).error !== null)

// ── Removing a guest ───────────────────────────────────────────────────────────────────────────────────────────────
const third = (await db.query(`select id from public.group_guest_players where game_name = 'Third'`)).rows[0].id
const c3 = (await as(U.coach, `insert into public.trial_candidates (group_id, display_name, role, guest_id) values ($1, 'Third', 'TOP', $2) returning id`, [G, third])).rows[0]?.id
check('a player cannot remove a guest', /FORBIDDEN/.test((await as(U.player, 'select public.remove_group_guest($1)', [third])).error ?? ''))
check('a coach removes a guest', !(await as(U.coach, 'select public.remove_group_guest($1)', [third])).error)
check('the trial file stays, unlinked', (await db.query('select guest_id, group_id from public.trial_candidates where id = $1', [c3])).rows[0]?.guest_id === null)

// ── Rollback ─────────────────────────────────────────────────────────────────────────────────────────────────────
await db.query(`update public.trial_candidates set status = 'invited' where id = $1`, [c3])
err = null
try { await db.exec(rollback) } catch (e) { err = e.message }
check('the rollback applies', err === null, err)
const left = (await db.query(`select count(*)::int as n from pg_class where relnamespace = 'public'::regnamespace and relname in ('group_guest_players', 'group_guest_games', 'team_stats_selection')`)).rows[0].n
check('the rollback drops the new tables', left === 0)
check('an invited candidate goes back to trialing', (await db.query('select status from public.trial_candidates where id = $1', [c3])).rows[0].status === 'trialing')
check('after the rollback an analyst writes trials again (e10 rights)', !(await as(U.analyst, `insert into public.trial_candidates (group_id, display_name, role) values ($1, 'A', 'TOP')`, [G])).error)
check('after the rollback the manager sees no trial (e10 rights)', (await as(U.manager, 'select id from public.trial_candidates')).rows.length === 0)
err = null
try { await db.exec(migration) } catch (e) { err = e.message }
check('the migration applies again after the rollback', err === null, err)

await db.close()
console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`)
process.exit(failures === 0 ? 0 : 1)
