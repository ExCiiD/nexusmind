import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  computeResult, finishTournament, listTournaments, notReady, saveMatch, saveTournament, setResult, stageColumns, stageOfMatch,
  hasTournamentsV2, legacyTournamentPayload, tournamentLogoUrl, tournamentPayload, trophiesOf, uploadTournamentLogo,
} from '../../src/lib/tournamentsCore'
import { canManageTournaments } from '../../src/lib/permissions'
import type { Stage } from '../../src/lib/bracketCore'

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'in']) c[m] = vi.fn().mockReturnValue(c)
  c.maybeSingle = vi.fn().mockResolvedValue(result)
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}

describe('stage ⇄ row', () => {
  const stages: Stage[] = [
    { phase: 'pool', pool: 'A' }, { phase: 'single', roundFromEnd: 3 }, { phase: 'upper', roundFromEnd: 0 },
    { phase: 'lower', roundFromEnd: 2 }, { phase: 'third_place' }, { phase: 'grand_final', fromLower: true, reset: true },
  ]
  it('round-trips every stage of the engine', () => {
    for (const s of stages) expect(stageOfMatch(stageColumns(s))).toEqual(s.phase === 'pool' ? { phase: 'pool', pool: 'A' } : s)
  })
  it('no stage, an unknown phase or a bracket phase without its round read as none', () => {
    expect(stageColumns(null)).toEqual({ phase: null, pool_name: null, round_from_end: null, gf_from_lower: false, gf_reset: false })
    expect(stageOfMatch({ phase: 'semi', pool_name: null, round_from_end: 1, gf_from_lower: false, gf_reset: false })).toBeNull()
    expect(stageOfMatch({ phase: 'upper', pool_name: null, round_from_end: null, gf_from_lower: false, gf_reset: false })).toBeNull()
  })
})

describe('reads', () => {
  it('answer null while the server has not the tables (migration not applied)', async () => {
    const sb = { from: vi.fn(() => chain({ data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.tournaments'" } })) } as never
    expect(await listTournaments(sb, 'g')).toBeNull()
    const rpcSb = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }) } as never
    expect(await trophiesOf(rpcSb, 'u')).toEqual([])
    expect(notReady({ code: '42501', message: 'FORBIDDEN' })).toBe(false)
  })

  it('maps a bundle, the match stage included', async () => {
    const rows: Record<string, unknown[]> = {
      tournament_series: [{ id: 's', group_id: 'g', name: 'League', color: '#112233', logo_path: null }],
      tournaments: [{ id: 't', group_id: 'g', series_id: 's', name: 'League', color: '#112233', logo_path: null, kind: 'regular', format: 'double_elim', bracket_size: 8, grand_final_reset: false, third_place_match: false, starts_on: '2026-01-01', ends_on: '2026-03-01', games_per_week: 1, default_bo: 'bo3', reminder_weekday: 1, reminder_hour: 18, status: 'ongoing', final_place_from: null, final_place_to: null, finished_at: null }],
      tournament_teams: [{ id: 'k', tournament_id: 't', name: 'Rivals', opponent_key: null, opgg_url: null, players: [{ riotId: 'A#EUW', role: 'MID' }], pool_name: null, seed: null }],
      tournament_matches: [{ id: 'm', tournament_id: 't', calendar_event_id: 'e', phase: 'lower', pool_name: null, round_from_end: 3, gf_from_lower: false, gf_reset: false, opponent_team_id: 'k', bo: 'bo3', our_score: 2, their_score: 1, result: 'win', result_source: 'computed', result_set_by: null, asked_lead_at: null, asked_manager_at: null }],
      tournament_player_records: [{ tournament_id: 't', user_id: 'u', guest_id: null, display_name: 'P1', games_played: 2, games_total: 3, place_from: null, place_to: null }],
      tournament_weeks: [{ tournament_id: 't', week_key: '2026-01-05', state: 'scheduled' }],
      tournament_other_matches: [{ id: 'o', tournament_id: 't', phase: 'upper', pool_name: null, round_from_end: 2, gf_from_lower: false, gf_reset: false, team_a_id: 'k', team_b_id: null, score_a: 3, score_b: 1, played_at: null }],
    }
    const sb = { from: vi.fn((t: string) => chain({ data: rows[t], error: null })) } as never
    const b = await listTournaments(sb, 'g')
    expect(b?.tournaments[0]).toMatchObject({ kind: 'regular', bracketSize: 8, reminderHour: 18, teamCount: null, boByPhase: null, importSource: null })
    expect(b?.matches[0].stage).toEqual({ phase: 'lower', roundFromEnd: 3 })
    expect(b?.teams[0].players).toEqual([{ riotId: 'A#EUW', role: 'MID' }])
    expect(b?.records[0]).toMatchObject({ gamesPlayed: 2, gamesTotal: 3 })
    expect(b?.weeks).toEqual([{ tournamentId: 't', weekKey: '2026-01-05', state: 'scheduled' }])
    expect(b?.otherMatches[0]).toEqual({ id: 'o', tournamentId: 't', stage: { phase: 'upper', roundFromEnd: 2 }, teamAId: 'k', teamBId: null, scoreA: 3, scoreB: 1, playedAt: null })
  })
})

describe('writes', () => {
  it('a tournament payload clears what its kind and format do not use', () => {
    const p = tournamentPayload({ kind: 'oneshot', format: 'league', bracketSize: 8, startsOn: '2026-01-01', endsOn: '2026-01-02', reminderWeekday: 3, reminderHour: 20, gamesPerWeek: 2 })
    expect(p).toMatchObject({ bracket_size: null, reminder_weekday: null, reminder_hour: null, games_per_week: null, status: 'planned', default_bo: 'bo3' })
    const r = tournamentPayload({ kind: 'regular', format: 'double_elim', bracketSize: 8, startsOn: '2026-01-01', endsOn: '2026-03-01', reminderWeekday: 3, reminderHour: 20 })
    expect(r).toMatchObject({ bracket_size: 8, reminder_weekday: 3, reminder_hour: 20, games_per_week: null, team_count: null, bo_by_phase: null, import_source: null })
  })

  it('Tournois v2: a draft, the team count, the formats per phase and the import source', () => {
    const draft = tournamentPayload({ kind: 'regular', name: ' Ligue ', startsOn: '2026-12-07', endsOn: '2027-02-14' })
    expect(draft).toMatchObject({ name: 'Ligue', format: null, bracket_size: null, team_count: null, games_per_week: null, reminder_weekday: null, reminder_hour: null, default_bo: 'bo3' })
    // A day without an hour is no reminder.
    expect(tournamentPayload({ kind: 'regular', startsOn: '2026-12-07', endsOn: '2027-02-14', reminderWeekday: 2 })).toMatchObject({ reminder_weekday: null, reminder_hour: null })
    const full = tournamentPayload({
      kind: 'oneshot', format: 'pools_double', teamCount: 7, bracketSize: 4, startsOn: '2026-12-12', endsOn: '2026-12-13',
      boByPhase: { pool: 'bo1', bracket: 'bo3', final: 'bo5', quarter: 'bo1' } as never, importSource: { provider: 'toornament', url: 'https://play.toornament.com/x', externalId: '42' },
    })
    expect(full).toMatchObject({ bracket_size: 8, team_count: 7, bo_by_phase: { pool: 'bo1', bracket: 'bo3', final: 'bo5' }, default_bo: 'bo3',
      import_source: { provider: 'toornament', url: 'https://play.toornament.com/x', external_id: '42' } })
    expect(tournamentPayload({ kind: 'oneshot', format: 'league', teamCount: 9, startsOn: '2026-12-12', endsOn: '2026-12-13' })).toMatchObject({ bracket_size: null, team_count: 9 })
  })

  it('before the v2 migration, a draft saves with the Lot 26 defaults', async () => {
    const legacy = legacyTournamentPayload({ kind: 'regular', name: 'Ligue', startsOn: '2026-12-07', endsOn: '2027-02-14' })
    expect(legacy).toMatchObject({ format: 'single_elim', bracket_size: 8, games_per_week: 1, reminder_weekday: 1, reminder_hour: 10 })
    expect(legacy).not.toHaveProperty('team_count')
    expect(legacy).not.toHaveProperty('bo_by_phase')
    expect(legacyTournamentPayload({ kind: 'oneshot', format: 'single_elim', teamCount: 2, startsOn: '2026-12-12', endsOn: '2026-12-12' })).toMatchObject({ bracket_size: 4 })
    expect(legacyTournamentPayload({ kind: 'oneshot', format: 'league', startsOn: '2026-12-12', endsOn: '2026-12-12' })).toMatchObject({ bracket_size: null, games_per_week: null })

    const probe = (error: unknown) => ({ from: vi.fn(() => ({ select: () => ({ limit: () => Promise.resolve({ data: [], error }) }) })), rpc: vi.fn().mockResolvedValue({ data: 'id', error: null }) })
    const old = probe({ code: '42703', message: 'column tournaments.team_count does not exist' })
    expect(await hasTournamentsV2(old as never)).toBe(false)
    await saveTournament(old as never, 'g', null, { kind: 'regular', name: 'Ligue', startsOn: '2026-12-07', endsOn: '2027-02-14' })
    expect(old.rpc.mock.calls[0][1].p).toMatchObject({ format: 'single_elim', reminder_weekday: 1 })
    const v2 = probe(null)
    await saveTournament(v2 as never, 'g', null, { kind: 'regular', name: 'Ligue', startsOn: '2026-12-07', endsOn: '2027-02-14' })
    expect(v2.rpc.mock.calls[0][1].p).toMatchObject({ format: null, reminder_weekday: null })
    expect(v2.from).toHaveBeenCalledTimes(1)
    await saveTournament(v2 as never, 'g', null, { kind: 'oneshot', name: 'Cup', startsOn: '2026-12-07', endsOn: '2026-12-07' })
    expect(v2.from).toHaveBeenCalledTimes(1) // one probe a client
  })

  it('sends the RPCs their arguments, and reads their error codes', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: 'm1', error: null }).mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'FORBIDDEN' } })
      .mockResolvedValueOnce({ data: { wins: 1, losses: 0, state: 'undetermined' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'INVALID' } })
      .mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'DUPLICATE' } })
    const sb = { rpc } as never
    expect(await saveMatch(sb, 't', null, { calendarEventId: 'e', stage: { phase: 'grand_final', fromLower: true, reset: false }, bo: 'bo5' })).toBe('m1')
    expect(rpc.mock.calls[0]).toEqual(['save_tournament_match', { p_tournament: 't', p_match: null, p: { calendar_event_id: 'e', opponent_team_id: null, played_at: null, bo: 'bo5', phase: 'grand_final', pool_name: null, round_from_end: null, gf_from_lower: true, gf_reset: false } }])
    await expect(setResult(sb, 'm', 'win', 2, 0)).rejects.toThrow('FORBIDDEN')
    expect(await computeResult(sb, 'm')).toEqual({ wins: 1, losses: 0, state: 'undetermined' })
    await expect(finishTournament(sb, 't', 0)).rejects.toThrow('INVALID')
    await expect(saveTournament(sb, 'g', null, { kind: 'oneshot', format: 'single_elim', bracketSize: 8, startsOn: '2026-01-01', endsOn: '2026-01-01' })).rejects.toThrow('DUPLICATE')
  })

  it("builds a logo's public address from its path only", () => {
    const path = '11111111-1111-1111-1111-111111111111/tournaments/22222222-2222-2222-2222-222222222222.webp'
    expect(tournamentLogoUrl('https://x.supabase.co/', path)).toBe(`https://x.supabase.co/storage/v1/object/public/group-logos/${path}`)
    expect(tournamentLogoUrl('https://x.supabase.co', '../../etc/passwd')).toBeNull()
    expect(tournamentLogoUrl('https://x.supabase.co', null)).toBeNull()
  })
})

describe('tournament logo and rights', () => {
  const G = '11111111-1111-1111-1111-111111111111'
  it("uploads into the group's tournaments folder, a new name each time, and returns the path the RPCs accept", async () => {
    const upload = vi.fn().mockResolvedValue({ error: null })
    const sb = { storage: { from: vi.fn(() => ({ upload })) } } as never
    const a = await uploadTournamentLogo(sb, G, { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/webp' })
    const b = await uploadTournamentLogo(sb, G, { bytes: new Uint8Array([1]), contentType: 'image/png' })
    expect(a).toMatch(new RegExp(`^${G}/tournaments/[0-9a-f-]{36}\\.webp$`))
    expect(b).toMatch(/\.png$/)
    expect(a).not.toBe(b)
    expect(upload.mock.calls[0][2]).toMatchObject({ contentType: 'image/webp', upsert: false })
  })

  it('refuses an empty or too large image, and reads a storage refusal as FORBIDDEN', async () => {
    const sb = { storage: { from: () => ({ upload: vi.fn().mockResolvedValue({ error: { message: 'new row violates row-level security policy', statusCode: '403' } }) }) } } as never
    await expect(uploadTournamentLogo(sb, G, { bytes: new Uint8Array(0), contentType: 'image/webp' })).rejects.toThrow('INVALID')
    await expect(uploadTournamentLogo(sb, G, { bytes: new Uint8Array(512 * 1024 + 1), contentType: 'image/webp' })).rejects.toThrow('INVALID')
    await expect(uploadTournamentLogo(sb, '../x', { bytes: new Uint8Array(1), contentType: 'image/webp' })).rejects.toThrow('INVALID')
    await expect(uploadTournamentLogo(sb, G, { bytes: new Uint8Array(1), contentType: 'image/webp' })).rejects.toThrow('FORBIDDEN')
  })

  it('canManageTournaments mirrors the SQL: owner, managers, head coach — not the assistant nor a captain', () => {
    expect(canManageTournaments('owner')).toBe(true)
    expect(canManageTournaments('manager')).toBe(true)
    expect(canManageTournaments('player', ['manager'])).toBe(true)
    expect(canManageTournaments('coach', [], null)).toBe(true)
    expect(canManageTournaments('coach', [], 'assistant')).toBe(false)
    expect(canManageTournaments('analyst')).toBe(false)
    expect(canManageTournaments('player')).toBe(false)
  })
})

describe('the migration file (20261204170000_tournaments)', () => {
  const root = join(__dirname, '..', '..')
  const sql = readFileSync(join(root, 'supabase/migrations/20261204170000_tournaments.sql'), 'utf8')
  const rollback = readFileSync(join(root, 'supabase/rollback/20261204170000_rollback.sql'), 'utf8')

  it('every security definer function pins its search_path; the jobs start off', () => {
    for (const m of sql.matchAll(/create or replace function [\s\S]*?\$\$;/g)) {
      if (/security definer/.test(m[0])) expect(m[0]).toMatch(/set search_path = ''/)
    }
    expect(sql).toMatch(/function private\.tournament_jobs_enabled\(\)[\s\S]*?select false/)
    expect(sql).toContain("if exists (select 1 from pg_extension where extname = 'pg_cron')")
  })

  it('clients only read the tables; anon runs nothing', () => {
    expect(sql).toMatch(/revoke all on table public\.tournament_series, public\.tournaments[\s\S]*?from public, anon, authenticated;/)
    expect(sql).toMatch(/grant select on table public\.tournament_series/)
    expect(sql).not.toMatch(/grant (insert|update|delete)/)
    expect(sql).toContain("execute format('revoke all on function %s from public, anon', f)")
  })

  it('the rollback drops every table and function it adds', () => {
    for (const t of ['tournament_series', 'tournaments', 'tournament_teams', 'tournament_matches', 'tournament_other_matches', 'tournament_weeks', 'tournament_player_records', 'user_trophy_settings']) {
      expect(sql).toContain(`create table if not exists public.${t} (`)
      expect(rollback).toContain(`drop table if exists public.${t};`)
    }
    for (const m of sql.matchAll(/create or replace function ((?:public|private)\.\w+)\(/g)) expect(rollback).toContain(`drop function if exists ${m[1]}(`)
  })
})
