import { describe, it, expect, vi } from 'vitest'
import { planningStaffIds } from '../../src/lib/planningView'
import { createTeamInvitePack, listAccessInviteLinks, listTeamInvitePacks } from '../../src/lib/accessCore'
import type { GroupMember } from '../../src/lib/collab'

// 10/12/2026: « Mes dispos » for the staff, the team link generator's client side.

const member = (userId: string, role: GroupMember['role'], alsoPlays = false) => ({ userId, role, alsoPlays }) as unknown as GroupMember

describe('planningStaffIds', () => {
  const members = [member('o', 'owner'), member('c', 'coach'), member('m', 'manager'), member('a', 'analyst'), member('p', 'player'), member('op', 'owner', true)]
  it('lists the staff who do not play, never the players', () => {
    expect(planningStaffIds(members)).toEqual(['o', 'c', 'm', 'a'])
  })
  it('skips someone already followed as a player', () => {
    expect(planningStaffIds(members, ['c'])).toEqual(['o', 'm', 'a'])
  })
})

const TOKEN = 'A'.repeat(43)

describe('createTeamInvitePack', () => {
  it('turns the 7 tokens into links', async () => {
    const sb = { rpc: vi.fn().mockResolvedValue({ data: { groupId: 'g', packId: 'p', expiresAt: '2026-12-17T00:00:00Z', tokens: Array(7).fill(TOKEN) }, error: null }) }
    const pack = await createTeamInvitePack(sb as never, { groupName: '  Les Sept ' })
    expect(sb.rpc).toHaveBeenCalledWith('create_team_invite_pack', { p_group_name: 'Les Sept', p_days: 7 })
    expect(pack.links).toHaveLength(7)
    expect(pack.links[0]).toBe(`https://asc3nd.app/invite#${TOKEN}`)
  })
  it.each([
    ['rate_limited', 'TEAM_PACK_RATE_LIMITED'],
    ['quota', 'INVITE_LINK_QUOTA'],
    ['too many groups', 'TOO_MANY_GROUPS'],
    ['forbidden', 'FORBIDDEN'],
  ])('maps %s to %s', async (message, code) => {
    const sb = { rpc: vi.fn().mockResolvedValue({ data: null, error: { message } }) }
    await expect(createTeamInvitePack(sb as never, { groupName: 'X' })).rejects.toThrow(code)
  })
})

/** A chainable stand-in for sb.from(...).select(...).order(...).limit(...) / .in(...). */
function from(results: Record<string, Array<{ data: unknown; error: unknown }>>) {
  return vi.fn((table: string) => {
    const next = () => results[table].shift()!
    const chain: Record<string, unknown> = {}
    for (const k of ['select', 'order']) chain[k] = () => chain
    chain.limit = () => Promise.resolve(next())
    chain.in = () => Promise.resolve(next())
    return chain
  })
}

describe('listAccessInviteLinks', () => {
  it('falls back without pack_id on a server without the migration', async () => {
    const sb = { from: from({ access_invite_links: [
      { data: null, error: { code: '42703', message: 'column pack_id does not exist' } },
      { data: [{ id: 'l', note: null, created_at: 'c', expires_at: 'e', revoked: false, used_at: null }], error: null },
    ] }) }
    const links = await listAccessInviteLinks(sb as never)
    expect(links).toEqual([{ id: 'l', note: null, createdAt: 'c', expiresAt: 'e', revoked: false, usedAt: null, packId: undefined }])
  })
})

describe('listTeamInvitePacks', () => {
  it('counts who joined and what is still valid', async () => {
    const now = Date.parse('2026-12-10T12:00:00Z')
    const sb = { from: from({
      team_invite_packs: [{ data: [{ id: 'p', group_id: 'g', created_at: 'c', expires_at: '2026-12-17T00:00:00Z', groups: { name: 'Les Sept' } }], error: null }],
      access_invite_links: [{ data: [
        { pack_id: 'p', used_at: 'u', expires_at: '2026-12-17T00:00:00Z' },
        { pack_id: 'p', used_at: null, expires_at: '2026-12-17T00:00:00Z' },
        { pack_id: 'p', used_at: null, expires_at: '2026-12-01T00:00:00Z' },
      ], error: null }],
    }) }
    expect(await listTeamInvitePacks(sb as never, now)).toEqual([
      { id: 'p', groupId: 'g', groupName: 'Les Sept', createdAt: 'c', expiresAt: '2026-12-17T00:00:00Z', joined: 1, pending: 1 },
    ])
  })
  it('is empty on a server without the table', async () => {
    const sb = { from: from({ team_invite_packs: [{ data: null, error: { code: '42P01', message: 'missing' } }] }) }
    expect(await listTeamInvitePacks(sb as never)).toEqual([])
  })
})
