import { describe, it, expect, vi } from 'vitest'
import { listCandidates, createCandidate, setCandidateStatus, addEvaluation, updateCandidate } from '../../src/lib/trialsCore'

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'in']) c[m] = vi.fn().mockReturnValue(c)
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}

describe('listCandidates', () => {
  it('hydrates a candidate with its evaluations', async () => {
    const candidates = chain({
      data: [{ id: 'c1', group_id: 'g1', display_name: 'Jg Candidate', role: 'JUNGLE', user_id: null, status: 'trialing', period_start: '2026-11-14', period_end: '2026-11-28', notes: null, created_by: 'u1', created_at: 't', updated_at: 't' }],
      error: null,
    })
    const evaluations = chain({ data: [{ id: 'e1', candidate_id: 'c1', criterion: 'Macro', score: 4, note: null, created_by: 'u1', created_at: 't' }], error: null })
    const sb = { from: vi.fn((t: string) => ({ trial_candidates: candidates, trial_evaluations: evaluations }[t])) } as never

    const out = await listCandidates(sb, 'g1')
    expect(out).toHaveLength(1)
    expect(out[0].displayName).toBe('Jg Candidate')
    expect(out[0].evaluations).toEqual([{ id: 'e1', candidateId: 'c1', criterion: 'Macro', score: 4, note: null, createdBy: 'u1', createdAt: 't' }])
  })

  it('throws on a read error', async () => {
    const sb = { from: vi.fn(() => chain({ data: null, error: { message: 'boom' } })) } as never
    await expect(listCandidates(sb, 'g1')).rejects.toThrow('boom')
  })

  it('maps a permission error to FORBIDDEN', async () => {
    const sb = { from: vi.fn(() => chain({ data: null, error: { message: 'permission denied', code: '42501' } })) } as never
    await expect(listCandidates(sb, 'g1')).rejects.toThrow('FORBIDDEN')
  })
})

describe('createCandidate / setCandidateStatus / addEvaluation', () => {
  it('createCandidate inserts with null defaults for optional fields', async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'c1' }, error: null }) }) }))
    const sb = { from: vi.fn(() => ({ insert })) } as never
    const id = await createCandidate(sb, 'g1', { displayName: 'Candidate X', role: 'TOP' })
    expect(id).toBe('c1')
    expect(insert).toHaveBeenCalledWith({ group_id: 'g1', display_name: 'Candidate X', role: 'TOP', period_start: null, period_end: null, notes: null })
  })

  it('setCandidateStatus updates the status', async () => {
    const update = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }))
    const sb = { from: vi.fn(() => ({ update })) } as never
    await setCandidateStatus(sb, 'c1', 'kept')
    expect(update).toHaveBeenCalledWith({ status: 'kept' })
  })

  it('addEvaluation inserts the criterion/score/note', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null })
    const sb = { from: vi.fn(() => ({ insert })) } as never
    await addEvaluation(sb, 'c1', { criterion: 'Macro', score: 4 })
    expect(insert).toHaveBeenCalledWith({ candidate_id: 'c1', criterion: 'Macro', score: 4, note: null })
  })
})

describe('tryouts (29/11)', () => {
  const candidateRow = { id: 'c1', group_id: 'g1', display_name: 'Guest', role: 'MID', user_id: null, status: 'invited', period_start: null, period_end: null, notes: null, guest_id: 'gu1', decided_at: null, created_by: 'u1', created_at: 't', updated_at: 't' }
  const guestRow = { id: 'gu1', group_id: 'g1', display_name: 'Guest', game_name: 'Guest', tag_line: 'EUW', platform: 'EUW1', puuid: 'p'.repeat(30), puuid_status: 'verified', source: 'opgg', lane: 'MID', lineup: null, merged_user_id: null, merged_at: null, created_by: 'u1', created_at: 't', updated_at: 't' }

  it('listCandidates attaches the guest and the games found with the team', async () => {
    const tables: Record<string, unknown> = {
      trial_candidates: chain({ data: [candidateRow], error: null }),
      trial_evaluations: chain({ data: [], error: null }),
      group_guest_players: chain({ data: [guestRow], error: null }),
      group_guest_games: (() => { const c = chain({ data: [{ guest_id: 'gu1', match_id: 'EUW1_1', queue_id: 440, played_at: '2026-11-28T20:00:00Z', win: true, teammates: 4 }], error: null }); (c as Record<string, unknown>).limit = vi.fn().mockReturnValue(c); return c })(),
    }
    const sb = { from: vi.fn((t: string) => tables[t]) } as never
    const [c] = await listCandidates(sb, 'g1')
    expect(c.status).toBe('invited')
    expect(c.guest?.gameName).toBe('Guest')
    expect(c.games).toHaveLength(1)
    expect(c.games[0]).toMatchObject({ matchId: 'EUW1_1', win: true, teammates: 4 })
  })

  it('listCandidates falls back to the old columns before the migration', async () => {
    let calls = 0
    const old = chain({ data: [{ ...candidateRow, status: 'trialing', guest_id: undefined, decided_at: undefined }], error: null })
    const missing = chain({ data: null, error: { message: 'column does not exist', code: '42703' } })
    const sb = { from: vi.fn((t: string) => t === 'trial_candidates' ? (calls++ === 0 ? missing : old) : chain({ data: [], error: null })) } as never
    const [c] = await listCandidates(sb, 'g1')
    expect(c.guestId).toBeNull()
    expect(c.games).toEqual([])
  })

  it('createCandidate only sends status and guest_id when set', async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'c2' }, error: null }) }) }))
    const sb = { from: vi.fn(() => ({ insert })) } as never
    await createCandidate(sb, 'g1', { displayName: 'X', role: 'ADC', status: 'invited', guestId: 'gu1' })
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ status: 'invited', guest_id: 'gu1' }))
  })

  it('updateCandidate maps the patch and skips an empty one', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn(() => ({ eq }))
    const sb = { from: vi.fn(() => ({ update })) } as never
    await updateCandidate(sb, 'c1', { status: 'trialing', notes: null, periodEnd: '2026-12-10' })
    expect(update).toHaveBeenCalledWith({ status: 'trialing', notes: null, period_end: '2026-12-10' })
    await updateCandidate(sb, 'c1', {})
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('02/12: a new target role on a trial with a guest moves the guest\'s lane too (one source of truth)', async () => {
    const rpc = vi.fn(() => Promise.resolve({ error: null }))
    const sb = {
      from: vi.fn(() => ({ update: () => ({ eq: () => Promise.resolve({ error: null }) }), select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: { guest_id: 'gu1' }, error: null }) }) }) })),
      rpc,
    } as never
    await updateCandidate(sb, 'c1', { role: 'SUPPORT' })
    expect(rpc).toHaveBeenCalledWith('update_group_guest', { p_guest: 'gu1', p_patch: { lane: 'SUPPORT' } })
  })

  it('updateCandidate reports a second trial file for the same guest as DUPLICATE', async () => {
    const sb = { from: vi.fn(() => ({ update: () => ({ eq: () => Promise.resolve({ error: { message: 'dup', code: '23505' } }) }) })) } as never
    await expect(updateCandidate(sb, 'c1', { guestId: 'gu1' })).rejects.toThrow('DUPLICATE')
  })
})
