import { describe, expect, it } from 'vitest'
import { listMemberLooks, setMyCardLook } from '../../src/lib/collabCore'
import { cardLookForMember } from '../../src/lib/playerCard'
import { DEFAULT_CARD_LOOK } from '../../src/lib/cardLookCore'

// 05/12: the Lobby card look is shared on the memberships, so any member's app draws a winner's award card as they see it.

/** A chainable Supabase stub: every awaited query answers the next result; the calls are recorded. */
function fakeSupabase(results: Array<{ data?: unknown; error?: unknown }>) {
  const calls: unknown[][] = []
  const make = (): any => {
    const q: any = {}
    for (const m of ['select', 'update', 'eq', 'in']) q[m] = (...a: unknown[]) => { calls.push([m, ...a]); return q }
    q.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...(results.shift() ?? {}) }).then(ok, ko)
    return q
  }
  return { sb: { from: (t: string) => { calls.push(['from', t]); return make() } } as never, calls }
}

describe('shared card look', () => {
  it('reads it sanitized, only for the members who shared one', async () => {
    const { sb } = fakeSupabase([
      { data: [{ group_id: 'g1' }] },
      { data: [
        { user_id: 'a', riot_id: 'Ayura#EUW', profile_icon: null, profile_banner: null, card_champion: null, card_skin_num: null, card_look: { ...DEFAULT_CARD_LOOK, background: 'river', tintStrength: 40 } },
        { user_id: 'b', riot_id: 'Kzy#EUW', profile_icon: null, profile_banner: null, card_champion: null, card_skin_num: null, card_look: { background: 'https://evil.example/x.png', blur: 9999 } },
        { user_id: 'c', riot_id: 'Njord#EUW', profile_icon: null, profile_banner: null, card_champion: null, card_skin_num: null, card_look: null },
      ] },
    ])
    const looks = await listMemberLooks(sb, 'u1')
    const a = looks.find((l) => l.userId === 'a')!
    expect(a.cardLook?.background).toBe('river')
    expect(a.cardLook?.tintStrength).toBe(40)
    // Never a URL: an unknown background falls back to the default, numbers are clamped.
    const b = looks.find((l) => l.userId === 'b')!
    expect(b.cardLook?.background).toBe(DEFAULT_CARD_LOOK.background)
    expect(b.cardLook!.blur).toBeLessThanOrEqual(20)
    expect('cardLook' in looks.find((l) => l.userId === 'c')!).toBe(false)
    expect(cardLookForMember({ ign: 'Ayura', tagLine: 'EUW' }, looks)?.background).toBe('river')
    expect(cardLookForMember({ ign: 'Njord', tagLine: 'EUW' }, looks)).toBeNull()
  })

  it('writes only the memberships whose look differs', async () => {
    const look = { ...DEFAULT_CARD_LOOK, background: 'river' as const }
    const same = fakeSupabase([{ data: [{ group_id: 'g1', card_look: look }, { group_id: 'g2', card_look: look }] }])
    expect(await setMyCardLook(same.sb, 'u1', look)).toBe(true)
    expect(same.calls.some((c) => c[0] === 'update')).toBe(false)

    const stale = fakeSupabase([{ data: [{ group_id: 'g1', card_look: look }, { group_id: 'g2', card_look: null }] }, { error: null }])
    expect(await setMyCardLook(stale.sb, 'u1', look)).toBe(true)
    expect(stale.calls.find((c) => c[0] === 'update')?.[1]).toEqual({ card_look: look })
    expect(stale.calls.find((c) => c[0] === 'in')).toEqual(['in', 'group_id', ['g2']])
  })
})
