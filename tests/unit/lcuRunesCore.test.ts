import { describe, expect, it } from 'vitest'
import { importPlan, parseChampSelect, parseClientPages, parseCreatedPageId, parseOwnedPageCount } from '../../electron/main/lcuRunesCore'

describe('client rune pages', () => {
  const pages = parseClientPages([
    { id: 1, name: 'Mine', isEditable: true, isDeletable: true },
    { id: 2, name: 'Ascend · Conq', isEditable: true, isDeletable: true },
    { id: 50, name: 'Default', isEditable: false, isDeletable: false },
    { id: 'x', name: 'bad' },
  ])
  it('reads pages and drops malformed ones', () => {
    expect(pages.map((p) => [p.id, p.editable])).toEqual([[1, true], [2, true], [50, false]])
  })
  it("replaces only the page Ascend wrote (its kept id), while it still carries Ascend's name (Cyber MB2)", () => {
    expect(importPlan(pages, 2, 2)).toEqual({ replaceId: 2 })
    // No kept id: a page the player named « Ascend · … » is not touched, a free slot is used.
    expect(importPlan(pages, 3, null)).toEqual({ replaceId: null })
    expect(importPlan(pages, 2, null)).toBe('no-slot')
    // The kept id now points at the player's own page (renamed): not touched.
    expect(importPlan(pages, 2, 1)).toBe('no-slot')
    // The kept id is gone (deleted in the client): free slot.
    expect(importPlan(pages, 3, 99)).toEqual({ replaceId: null })
  })
  it('reads the id of the page the client created', () => {
    expect(parseCreatedPageId({ id: 1234, name: 'Ascend · x' })).toBe(1234)
    expect(parseCreatedPageId({ id: 'x' })).toBeNull()
    expect(parseCreatedPageId(null)).toBeNull()
  })
  it('uses a free slot, never the player’s pages, and says when there is none', () => {
    const mine = pages.filter((p) => p.id !== 2)
    expect(importPlan(mine, 3, null)).toEqual({ replaceId: null })
    expect(importPlan(mine, 1, null)).toBe('no-slot')
    expect(importPlan(mine, null, null)).toEqual({ replaceId: null })
  })
  it('reads the owned page count', () => {
    expect(parseOwnedPageCount({ ownedPageCount: 22 })).toBe(22)
    expect(parseOwnedPageCount({ ownedPageCount: 'x' })).toBeNull()
    expect(parseOwnedPageCount(null)).toBeNull()
  })
})

describe('parseChampSelect', () => {
  const session = (o: Record<string, unknown> = {}) => ({
    gameId: 123456, localPlayerCellId: 2,
    myTeam: [{ cellId: 1, championId: 99, assignedPosition: 'top' }, { cellId: 2, championId: 266, assignedPosition: 'top' }],
    theirTeam: [{ cellId: 5, championId: 122 }, { cellId: 6, championId: 0 }, { cellId: 7, championId: 122 }],
    actions: [[{ actorCellId: 2, type: 'ban', completed: true }], [{ actorCellId: 2, type: 'pick', completed: true }]],
    ...o,
  })
  it('reads the locked champion, lane and shown enemies', () => {
    expect(parseChampSelect(session())).toEqual({ gameId: 123456, championId: 266, locked: true, lane: 'top', enemyIds: [122] })
  })
  it('is not locked while the pick action is in progress', () => {
    expect(parseChampSelect(session({ actions: [[{ actorCellId: 2, type: 'pick', completed: false }]] }))?.locked).toBe(false)
  })
  it('treats a set champion without actions (blind pick) as locked', () => {
    expect(parseChampSelect(session({ actions: [] }))?.locked).toBe(true)
  })
  it('returns null on garbage or without the local player', () => {
    expect(parseChampSelect(null)).toBeNull()
    expect(parseChampSelect({ localPlayerCellId: 9, myTeam: [] })).toBeNull()
    expect(parseChampSelect('x')).toBeNull()
  })
})
