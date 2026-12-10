import { describe, expect, it } from 'vitest'
import { emptyContent, type MatchupRow, type RunePageRow } from '../../src/lib/matchupBoardCore'
import { buildSharePayload, readSharedRow } from '../../src/lib/matchupShareCore'

const page = (id: string): RunePageRow => ({
  id, name: 'Conq', champion: 'Aatrox', lane: 'top', primaryStyleId: 8000, subStyleId: 8400,
  perkIds: [8010, 9111, 9104, 8299, 8446, 8444, 5008, 5008, 5011], keystoneId: 8010, note: '', updatedAt: '2026-12-01T00:00:00.000Z',
})
const row = (o: Partial<MatchupRow>): MatchupRow => ({
  id: 'm', champion: 'Aatrox', lane: 'top', opponent: 'Darius', verdict: 'hard', runePageId: null, content: emptyContent(), updatedAt: '2026-12-02T00:00:00.000Z', ...o,
})

describe('buildSharePayload', () => {
  it('holds this board only, and only the pages its cards use', () => {
    const p = buildSharePayload('Aatrox', 'top', [row({ id: 'a', runePageId: 'p1' }), row({ id: 'b', lane: 'mid', runePageId: 'p2' })], [page('p1'), page('p2'), page('p3')])
    expect(p.cards.map((c) => c.id)).toEqual(['a'])
    expect(p.pages.map((x) => x.id)).toEqual(['p1'])
  })
})

describe('readSharedRow', () => {
  const base = { id: 'r1', group_id: 'g', owner_id: 'u', champion: 'Aatrox', lane: 'top', updated_at: '2026-12-03T00:00:00Z' }
  it('round-trips a payload', () => {
    const payload = buildSharePayload('Aatrox', 'top', [row({ id: 'a', runePageId: 'p1', content: { ...emptyContent(), recap: 'r' } })], [page('p1')])
    const b = readSharedRow({ ...base, board: payload }, new Map([['u', 'Pseudo']]))
    expect(b?.ownerName).toBe('Pseudo')
    expect(b?.cards[0]).toMatchObject({ opponent: 'Darius', verdict: 'hard', runePageId: 'p1', content: { recap: 'r' } })
    expect(b?.pages[0].keystoneId).toBe(8010)
  })
  it('re-checks another member’s row: bad keys, duplicates, unknown pages, oversize text', () => {
    const b = readSharedRow({ ...base, board: {
      cards: [
        { id: 'a', opponent: 'Darius', verdict: 'nope', runePageId: 'ghost', content: { recap: 'x'.repeat(999), evil: 1 } },
        { id: 'b', opponent: 'Darius' },
        { id: 'c', opponent: '<script>' },
        { id: '../x', opponent: 'Teemo' },
      ],
      pages: [{ id: 'p', name: 'x', perkIds: [1, 2], primaryStyleId: 1, subStyleId: 2 }],
    } })
    expect(b?.cards).toHaveLength(1)
    expect(b?.cards[0]).toMatchObject({ verdict: null, runePageId: null })
    expect(b?.cards[0].content.recap.length).toBeLessThanOrEqual(160)
    expect(b?.pages).toEqual([])
  })
  it('refuses rows with a bad champion or lane', () => {
    expect(readSharedRow({ ...base, champion: 'x y', board: {} })).toBeNull()
    expect(readSharedRow({ ...base, lane: 'bot', board: {} })).toBeNull()
    expect(readSharedRow(null)).toBeNull()
  })
})
