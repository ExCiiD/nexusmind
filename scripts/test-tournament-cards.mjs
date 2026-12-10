#!/usr/bin/env node
/**
 * End-to-end check of supabase/migrations/20261207150000_tournament_cards.sql (tournament cards: participants, MVP,
 * staff draw, the manager's confirm-or-override step) and its rollback, on a throw-away Postgres (PGlite 0.3.16,
 * PostgreSQL 17) rebuilt from every migration of supabase/migrations. Never connects to production.
 *
 * Usage: node scripts/test-tournament-cards.mjs <folder where @electric-sql/pglite@0.3.16 is installed>
 */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { openPglite, replay, migrationFiles, forPglite, repo, migDir } from './lib/pgliteSupabase.mjs'

const pgliteDir = process.argv[2]
if (!pgliteDir) { console.error('Pass the folder that holds node_modules/@electric-sql/pglite.'); process.exit(2) }

const M = '20261207150000_tournament_cards.sql'
const migration = forPglite(readFileSync(join(migDir, M), 'utf-8'))
const rollback = readFileSync(join(repo, 'supabase/rollback/20261207150000_rollback.sql'), 'utf-8')

let failures = 0, passes = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
  if (ok) passes++; else failures++
}
const section = (t) => console.log(`\n── ${t}`)

const db = await openPglite(pgliteDir)
await replay(db, migrationFiles().filter((f) => f < M))
const one = async (sql, params) => (await db.query(sql, params)).rows[0]
const all = async (sql, params) => (await db.query(sql, params)).rows
async function fails(fn) { try { await fn(); return null } catch (e) { await db.exec('rollback').catch(() => {}); return e.message } }
async function as(user, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`) }
}
const code = async (fn) => { const e = await fails(fn); return e ? (e.match(/[A-Z_]{5,}/)?.[0] ?? e) : 'OK' }

// ── Seed ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const OWNER = u(1), MANAGER = u(2), HEAD = u(3), ASSIST = u(4), ANALYST = u(5), OUTSIDER = u(6), STRANGER = u(7)
const P = [u(11), u(12), u(13), u(14), u(15), u(16)]
const G = '1000000a-0000-0000-0000-00000000000c', G2 = '20000000-0000-0000-0000-000000000003'
for (const id of [OWNER, MANAGER, HEAD, ASSIST, ANALYST, OUTSIDER, STRANGER, ...P]) await db.query('insert into auth.users (id) values ($1)', [id])
await db.query(`insert into public.groups (id, name, kind, created_by) values ($1, 'Nova', 'team', $2), ($3, 'Autre', 'team', $4)`, [G, OWNER, G2, OUTSIDER])
const member = (g, user, roles, name = 'x') => db.query(`insert into public.group_members (group_id, user_id, role, display_name, roles) values ($1, $2, 'player', $4, $3::text[])`, [g, user, roles, name])
await member(G, OWNER, ['owner'], 'Rayn')
await member(G, MANAGER, ['manager'], 'Kenji')
await member(G, HEAD, ['coach'], 'Mira')
await member(G, ASSIST, ['coach'], 'Sol')
await member(G, ANALYST, ['analyst'], 'Sora')
await db.query(`update public.group_members set coach_level = 'head' where group_id = $1 and user_id = $2`, [G, HEAD])
await db.query(`update public.group_members set coach_level = 'assistant' where group_id = $1 and user_id = $2`, [G, ASSIST])
for (const [i, p] of P.entries()) await member(G, p, ['starter'], `P${i + 1}`)
await member(G2, OUTSIDER, ['owner'])
// P1's Lobby card: Ahri, skin 6 (shown when the card's champion is Ahri).
await db.query(`update public.group_members set card_champion = 'Ahri', card_skin_num = 6 where group_id = $1 and user_id = $2`, [G, P[0]])
await db.query(`update public.group_members set card_champion = 'Yasuo', card_skin_num = 2 where group_id = $1 and user_id = $2`, [G, MANAGER])

section('Migration')
let err = await fails(() => db.exec(migration))
check(`${M} applies after every other migration`, err === null, err)
err = await fails(() => db.exec(migration))
check(`${M} re-runs`, err === null, err)

const tournament = async (name, place, results = ['win', 'loss']) => {
  const id = await as(MANAGER, async () => (await one('select public.save_tournament($1, null, $2::jsonb) as id',
    [G, JSON.stringify({ name, kind: 'oneshot', starts_on: '2026-12-01', ends_on: '2026-12-20', color: '#4DA3FF' })])).id)
  for (const r of results) {
    await db.query(`insert into public.tournament_matches (tournament_id, group_id, bo, result, result_source) values ($1, $2, 'bo1', $3, $4)`,
      [id, G, r, r ? 'manager' : null])
  }
  await as(MANAGER, () => db.query('select public.finish_tournament($1, $2)', [id, place]))
  // The records the server counted: P1 … P5 played 10 of 10, P6 5 of 10 (sub), a guest record (no account).
  for (const [i, p] of P.entries()) {
    await db.query(`insert into public.tournament_player_records (tournament_id, group_id, player_key, user_id, puuid, display_name, games_played, games_total, finished_on)
      values ($1, $2, $3, $4, $5, $6, $7, 10, current_date)`, [id, G, `user:${p}`, p, `puuid-${i}-aaaaaaaaaaaaaaaaaaaa`, `P${i + 1}`, i === 5 ? 5 : 10])
  }
  await db.query(`insert into public.tournament_player_records (tournament_id, group_id, player_key, puuid, display_name, games_played, games_total, finished_on)
    values ($1, $2, 'puuid:guest-aaaaaaaaaaaaaaaaaaaa', 'guest-aaaaaaaaaaaaaaaaaaaa', 'Guest', 10, 10, current_date)`, [id, G])
  return id
}
const stats = (over = {}) => ({ games: 10, wins: 6, kills: 40, deaths: 20, assists: 60, kda: 5, winRate: 60, avgScore: 58.4,
  mainChampion: 'Ahri', bestChampion: 'Ahri', role: 'MID', bestMatch: { opponent: 'Kryptos', champion: 'Ahri', kills: 9, deaths: 1, assists: 14, score: 92, playedAt: '2026-12-05T18:00:00.000Z' }, ...over })
// Cyber TC2: what the server derives from the seed (tournamentCardsCore.comboFromDigest / frameFromDigest).
const md5 = (x) => createHash('md5').update(x).digest()
const SLOTS = ['ABCDEFGH', 'ABCDEFGH', 'ABCDEFGH', 'ABCDEFGH', 'ABCD', 'ABCD', 'ABC']
const comboAt = (seed, k) => { const b = md5(`tournament-card:combo:${seed}:${k}`); return SLOTS.map((l, i) => l[b[i] % l.length]).join('-') }
const frameOf = (seed) => (md5(`tournament-card:frame:${seed}`)[0] % 3) + 1
const payload = (over = {}) => ({
  mvp_user_id: P[0], auto_mvp_user_id: P[0], mvp_champion: 'Ahri',
  players: P.map((p, i) => ({ user_id: p, stats: stats(i === 0 ? {} : { mainChampion: 'Garen', bestChampion: 'Garen', avgScore: 40 + i }) })),
  ...over,
})
// Cyber TC1: the weekly cap counts the awards of the last 7 days; this moves them out of the window.
const ageAwards = () => db.query(`update public.tournament_card_awards set awarded_at = now() - interval '8 days'`)
// A card P already holds with this combination (outside any group, so the serials do not move).
const holdCombo = (user, key) => db.query(`insert into public.tournament_cards (user_id, tier, seed, tournament_name, color, finished_on, combo, combo_key, edition, serial)
  values ($1, 'mvp', 'held', 'Ancien', '#000000', current_date, '{}'::jsonb, $2, 'standard', 1) on conflict do nothing`, [user, key])
const award = (user, t, p) => as(user, async () => (await one('select public.award_tournament_cards($1, $2::jsonb) as n', [t, JSON.stringify(p)])).n)
const cards = (t) => all('select * from public.tournament_cards where tournament_id = $1 order by tier, user_id', [t])

section('Rights and state')
const T1 = await tournament('Ligue Nova', 1, ['win', 'win'])
check('a player cannot give the cards', (await code(() => award(P[1], T1, payload()))) === 'FORBIDDEN')
check('an outsider gets NOT_FOUND', (await code(() => award(OUTSIDER, T1, payload()))) === 'NOT_FOUND')
const OPEN = await as(MANAGER, async () => (await one('select public.save_tournament($1, null, $2::jsonb) as id',
  [G, JSON.stringify({ name: 'Ouvert', kind: 'oneshot', starts_on: '2026-12-01', ends_on: '2026-12-20' })])).id)
check('a tournament not finished is refused', (await code(() => award(MANAGER, OPEN, payload()))) === 'INVALID')
check('the assistant coach cannot (not a tournament manager)', (await code(() => award(ASSIST, T1, payload()))) === 'FORBIDDEN')

section('Validation')
check('an MVP below 60 % is refused', (await code(() => award(MANAGER, T1, payload({ mvp_user_id: P[5] })))) === 'INVALID')
check('an MVP not in the tournament is refused', (await code(() => award(MANAGER, T1, payload({ mvp_user_id: HEAD })))) === 'INVALID')
check('a player outside the records is refused', (await code(() => award(MANAGER, T1, payload({ players: [{ user_id: HEAD, stats: stats() }] })))) === 'INVALID')
check('a duplicate player is refused', (await code(() => award(MANAGER, T1, payload({ players: [payload().players[1], payload().players[1]] })))) === 'INVALID')
check('out-of-range stats are refused', (await code(() => award(MANAGER, T1, payload({ players: [{ ...payload().players[1], stats: stats({ avgScore: 101 }) }] })))) === 'INVALID')
check('a bad champion id is refused', (await code(() => award(MANAGER, T1, payload({ players: [{ ...payload().players[1], stats: stats({ mainChampion: '<img>' }) }] })))) === 'INVALID')
check('an MVP without stats is refused', (await code(() => award(MANAGER, T1, payload({ players: payload().players.slice(1) })))) === 'INVALID')
check('nothing was written by the refusals', (await cards(T1)).length === 0)

section('The award')
// TC2: a combination and frames sent by the client are ignored.
const n = await award(MANAGER, T1, payload({ auto_mvp_user_id: P[1], mvp_combos: [{ cadre: 'H', lisere: 'H', sceau: 'H', fond: 'H', coin: 'D', cimier: 'D', foil: 'C' }],
  players: [...payload().players.slice(1).map((x) => ({ ...x, frame: 3 })), { user_id: P[0], frame: 3, stats: { ...stats(), evil: 'x' } }] }))
const c1 = await cards(T1)
const mvp = c1.find((c) => c.tier === 'mvp')
const parts = c1.filter((c) => c.tier === 'participant')
const staff = c1.filter((c) => c.tier === 'staff')
check('cards: 5 participants (the MVP excluded, no guest) + 1 MVP + 5 staff', n === 11 && parts.length === 5 && !!mvp && staff.length === 5, { n, parts: parts.length, staff: staff.length })
check('the MVP card: the seed\'s first combination (not the client\'s), crowned (place 1), undefeated, series 1, serial 1', mvp?.combo_key === comboAt(`${T1}:${P[0]}`, 0)
  && mvp.combo?.cadre === mvp.combo_key[0]
  && mvp.edition === 'couronnee' && mvp.undefeated === true && mvp.series === 1 && mvp.serial === 1, mvp)
check('the MVP shows their Lobby skin when it is the same champion', mvp?.champion === 'Ahri' && mvp.skin_num === 6, mvp)
check('the snapshot: name, color, group, place, dates', mvp?.tournament_name === 'Ligue Nova' && mvp.color === '#4DA3FF' && mvp.group_name === 'Nova'
  && mvp.place_from === 1 && String(mvp.starts_on).length > 0 && mvp.display_name === 'P1', mvp)
check('the stats: known keys only, the record counts added', mvp?.stats.avgScore === 58.4 && mvp.stats.gamesPlayed === 10 && mvp.stats.gamesTotal === 10
  && !('evil' in (mvp?.stats ?? {})) && mvp.stats.bestMatch?.opponent === 'Kryptos', mvp?.stats)
const sub = parts.find((c) => c.user_id === P[5])
check('a sub gets a participant card, base skin', !!sub && sub.champion === 'Garen' && sub.skin_num === 0, sub)
check('every frame is the seed\'s, not the client\'s', parts.every((c) => c.frame === frameOf(`${T1}:${c.user_id}`)), parts.map((c) => [c.frame, frameOf(`${T1}:${c.user_id}`)]))
const roles = Object.fromEntries(staff.map((c) => [c.user_id, c.staff_role]))
check('staff roles: owner, manager, coach, assistant coach, analyst', roles[OWNER] === 'owner' && roles[MANAGER] === 'manager' && roles[HEAD] === 'coach'
  && roles[ASSIST] === 'assistant_coach' && roles[ANALYST] === 'analyst', roles)
check('the staff draw: the rarity is the stored roll\'s, a title of the role', staff.every((c) => {
  const rarity = c.draw_no < 7000 ? 'commune' : c.draw_no < 9400 ? 'rare' : c.draw_no < 9900 ? 'epique' : 'mythique'
  return c.rarity === rarity && new RegExp(`^${c.staff_role}\\.[0-7]$`).test(c.title_key)
}), staff.map((c) => [c.rarity, c.draw_no, c.title_key]))
const again = await cards(T1)
check('the draw is stored: read again, unchanged', staff.every((c) => again.find((x) => x.id === c.id)?.draw_no === c.draw_no))
check('no md5 formula left to predict it', (await one(`select to_regprocedure('private.tournament_card_roll(text, uuid, uuid)') is null as gone`)).gone === true)
const mgr = staff.find((c) => c.user_id === MANAGER)
check('a staff member shows their favourite champion; else none (the role emblem)', mgr?.champion === 'Yasuo' && mgr.skin_num === 2
  && staff.find((c) => c.user_id === HEAD)?.champion === null, staff.map((c) => c.champion))
const awardRow = await one('select * from public.tournament_card_awards where tournament_id = $1', [T1])
check('the override is recorded (computed P2, kept P1)', awardRow?.auto_mvp_user_id === P[1] && awardRow.mvp_user_id === P[0] && awardRow.overridden === true && awardRow.cards === 11, awardRow)
check('given once: DUPLICATE after', (await code(() => award(MANAGER, T1, payload()))) === 'DUPLICATE')

section('Rolls')
const dist = await one(`select count(*) filter (where r < 7000)::int as c, count(*) filter (where r >= 7000 and r < 9400)::int as ra,
  count(*) filter (where r >= 9400 and r < 9900)::int as e, count(*) filter (where r >= 9900)::int as m, min(r) as lo, max(r) as hi
  from (select private.tournament_card_random_roll() as r from generate_series(1, 20000)) x`)
check('rolls stay in 0 … 9,999 and spread like 70 / 24 / 5 / 1 %', dist.lo >= 0 && dist.hi <= 9999 && Math.abs(dist.c / 20000 - 0.70) < 0.02
  && Math.abs(dist.ra / 20000 - 0.24) < 0.02 && Math.abs(dist.e / 20000 - 0.05) < 0.01 && Math.abs(dist.m / 20000 - 0.01) < 0.005, dist)
check('rolls are random: 20 draws, 19 different values at least', (await one(`select count(distinct private.tournament_card_random_roll())::int as n from generate_series(1, 20)`)).n >= 19)

section('Never the same combination twice, series, serial, editions')
const T2 = await tournament('Coupe Hextech', 2, ['win', 'forfeit_win'])
// P1 already holds the seed's first candidate for T2: the second one is kept.
await holdCombo(P[0], comboAt(`${T2}:${P[0]}`, 0))
await award(MANAGER, T2, payload())
const m2 = (await cards(T2)).find((c) => c.tier === 'mvp')
check('never the same combination twice: the candidate P1 holds is skipped', m2?.combo_key === comboAt(`${T2}:${P[0]}`, 1) && m2.combo_key !== comboAt(`${T2}:${P[0]}`, 0), m2?.combo_key)
check('invaincu (no match lost, place 2), series 2, serial 2', m2?.edition === 'invaincu' && m2.series === 2 && m2.serial === 2, m2)
const T3 = await tournament('Nova Open', 3, ['win', 'loss'])
for (let k = 0; k < 64; k++) await holdCombo(P[0], comboAt(`${T3}:${P[0]}`, k))
check('every one of the 64 candidates already held: LIMIT', (await code(() => award(MANAGER, T3, payload()))) === 'LIMIT')
await db.query(`delete from public.tournament_cards where seed = 'held'`)
await award(MANAGER, T3, payload({ mvp_user_id: P[1], auto_mvp_user_id: P[1], mvp_champion: 'Garen' }))
const m3 = (await cards(T3)).find((c) => c.tier === 'mvp')
check('another MVP: standard (a loss), series 1, serial 3, no override', m3?.edition === 'standard' && m3.series === 1 && m3.serial === 3
  && (await one('select overridden from public.tournament_card_awards where tournament_id = $1', [T3])).overridden === false, m3)
section('A real tournament, three awards a week (Cyber TC1)')
const EMPTY = await tournament('Vide', 5, [])
check('no match with a result: INVALID', (await code(() => award(MANAGER, EMPTY, payload({ mvp_user_id: null, auto_mvp_user_id: null })))) === 'INVALID')
const NOGAMES = await tournament('Sans games', 5, ['win'])
await db.query('update public.tournament_player_records set games_played = 0 where tournament_id = $1', [NOGAMES])
check('no player with games: INVALID', (await code(() => award(MANAGER, NOGAMES, payload({ mvp_user_id: null, auto_mvp_user_id: null, players: [] })))) === 'INVALID')
const T4 = await tournament('Sans MVP', 5, ['loss'])
check('a fourth award in 7 days: LIMIT', (await code(() => award(MANAGER, T4, payload({ mvp_user_id: null, auto_mvp_user_id: null })))) === 'LIMIT')
check('… and nothing written', (await cards(T4)).length === 0)
await ageAwards()
await award(MANAGER, T4, payload({ mvp_user_id: null, auto_mvp_user_id: null }))
const c4 = await cards(T4)
check('no MVP: every player gets a participant card', c4.filter((c) => c.tier === 'participant').length === 6 && !c4.some((c) => c.tier === 'mvp'))

section('Staff contribution (the ledger, this group, this window)')
const T5 = await tournament('Contribution', 4)
const scrim = await one(`insert into public.scrims (group_id, title, scheduled_at, created_by) values ($1, 'S', now(), $2) returning id`, [G, HEAD])
const scrimOther = await one(`insert into public.scrims (group_id, title, scheduled_at, created_by) values ($1, 'S', now(), $2) returning id`, [G2, OUTSIDER])
const task = await one(`insert into public.tasks (group_id, title) values ($1, 'T') returning id`, [G])
const match = await one('select id from public.tournament_matches where tournament_id = $1 limit 1', [T5])
const pay = (action, object, ago = '1 hour', revoked = false) => db.query(`insert into public.staff_xp_ledger (user_id, action, object_id, xp, created_at, revoked_at)
  values ($1, $2, $3, 5, now() - $4::interval, case when $5 then now() end) on conflict do nothing`, [HEAD, action, object, ago, revoked])
await db.query('delete from public.staff_xp_ledger where user_id = $1', [HEAD])
await pay('scrim_prep', scrim.id)
await pay('scrim_prep', scrimOther.id)
await pay('task_done', task.id)
await pay('tournament_match', match.id)
await pay('tournament_result', match.id)
await pay('match_create', scrim.id, '400 days')
await pay('scrim_result', scrim.id, '1 hour', true)
const contrib = (await one('select private.tournament_staff_contribution($1, $2) as c', [T5, HEAD])).c
check('counts this group\'s objects in the window, not taken back', contrib.scrims === 1 && contrib.tasks === 1 && contrib.matches === 1
  && contrib.results === 1 && contrib.reviews === 0 && contrib.drafts === 0, contrib)
await award(MANAGER, T5, payload({ mvp_user_id: null }))
check('the staff card keeps it', (await one(`select stats from public.tournament_cards where tournament_id = $1 and user_id = $2`, [T5, HEAD])).stats.contribution?.scrims === 1)

section('Reading')
check('a member reads the group\'s cards', (await as(P[2], () => all('select id from public.tournament_cards where group_id = $1', [G]))).length > 20)
check('an outsider reads none', (await as(OUTSIDER, () => all('select id from public.tournament_cards'))).length === 0)
check('no client write', (await code(() => as(MANAGER, () => db.query(`update public.tournament_cards set rarity = 'mythique'`)))) !== 'OK')
check('no client insert', (await code(() => as(MANAGER, () => db.query(`insert into public.tournament_card_awards (tournament_id, group_id) values ($1, $2)`, [OPEN, G])))) !== 'OK')
const mine = await as(P[0], async () => (await one('select public.get_player_tournament_cards($1) as c', [P[0]])).c)
check('my cards: newest first, with seen_at, without awarded_by', mine.length === 5 && 'seen_at' in mine[0] && !('awarded_by' in mine[0]), mine.length)
check('a teammate reads them, without seen_at', !('seen_at' in (await as(P[2], async () => (await one('select public.get_player_tournament_cards($1) as c', [P[0]])).c))[0]))
check('a stranger: FORBIDDEN while private', (await code(() => as(STRANGER, () => one('select public.get_player_tournament_cards($1) as c', [P[0]])))) === 'FORBIDDEN')
await as(P[0], () => db.query('select public.set_my_trophies_public(true)'))
check('… readable once the trophy room is public', (await as(STRANGER, async () => (await one('select public.get_player_tournament_cards($1) as c', [P[0]])).c)).length === 5)

section('Seen')
const myMvp = (await cards(T1)).find((c) => c.tier === 'mvp')
await as(P[1], () => db.query('select public.mark_tournament_card_seen($1)', [myMvp.id]))
check('only the holder marks a card seen', (await one('select seen_at from public.tournament_cards where id = $1', [myMvp.id])).seen_at === null)
await as(P[0], () => db.query('select public.mark_tournament_card_seen($1)', [myMvp.id]))
const seen1 = (await one('select seen_at from public.tournament_cards where id = $1', [myMvp.id])).seen_at
await as(P[0], () => db.query('select public.mark_tournament_card_seen($1)', [myMvp.id]))
check('seen once, kept', seen1 !== null && String((await one('select seen_at from public.tournament_cards where id = $1', [myMvp.id])).seen_at) === String(seen1))

section('Outliving the tournament and the group')
await as(MANAGER, () => db.query('select public.delete_tournament($1)', [T3]))
check('a deleted tournament keeps its cards (tournament_id null), its award row goes', (await one(`select count(*)::int as n from public.tournament_cards where tournament_name = 'Nova Open' and tournament_id is null`)).n === 11
  && (await one('select count(*)::int as n from public.tournament_card_awards where tournament_id = $1', [T3])).n === 0)
await db.query('delete from public.groups where id = $1', [G])
check('a deleted group: the holders keep their cards', (await as(P[0], async () => (await one('select public.get_player_tournament_cards($1) as c', [P[0]])).c)).length === 5)
check('… the group\'s other members no longer read them', (await as(P[2], () => all('select id from public.tournament_cards where user_id = $1', [P[0]]))).length === 0)

section('Rollback')
err = await fails(() => db.exec(rollback))
check('rollback applies', err === null, err)
check('tables and functions gone', (await one(`select to_regclass('public.tournament_cards') is null and to_regclass('public.tournament_card_awards') is null
  and to_regprocedure('public.award_tournament_cards(uuid, jsonb)') is null as gone`)).gone === true)
err = await fails(() => db.exec(rollback))
check('rollback re-runs', err === null, err)
err = await fails(() => db.exec(migration))
check('the migration applies again after the rollback', err === null, err)

console.log(`\n${passes} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
