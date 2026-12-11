import { describe, it, expect, vi } from 'vitest'
import { planningStaffIds } from '../../src/lib/planningView'
import { listAccessInviteLinks } from '../../src/lib/accessCore'
import type { GroupMember } from '../../src/lib/collab'

// 10/12/2026: « Mes dispos » for the staff; the invite links' list (the team pack was withdrawn on 11/12).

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
