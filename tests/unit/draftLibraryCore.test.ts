import { describe, expect, it } from 'vitest'
import {
  addPick, answersOf, compositionProblem, answersProblem, emptyLanes, isLinked, linkedLanesOf, linkSummary, pairIncompatible,
  parseCompositionRow, parseThreatRow, partnersOf, removePick, roomCompositions, setIrreplaceable, setLinked, setPickKind,
  synergiesOf, threatListCounts, type CompLaneEntry, type DraftComposition,
} from '../../src/lib/draftLibraryCore'

// The spec's example (6.4): Braum with Jinx, Alistar with Jinx and Kai'Sa, Nautilus with Kai'Sa. Ezreal flex.
const lanes = (): CompLaneEntry[] => [
  { lane: 'TOP', champion: 'Ornn', irreplaceable: false, kind: 'flex', links: [], alternatives: [{ champion: 'Jax', kind: 'flex', links: [] }] },
  { lane: 'JUNGLE', champion: 'Sejuani', irreplaceable: true, kind: 'flex', links: [], alternatives: [] },
  { lane: 'MID', champion: 'Orianna', irreplaceable: true, kind: 'flex', links: [], alternatives: [] },
  { lane: 'ADC', champion: 'Ashe', irreplaceable: false, kind: 'flex', links: [], alternatives: [
    { champion: 'Ezreal', kind: 'flex', links: [] },
    { champion: 'Jinx', kind: 'situational', links: ['Braum', 'Alistar'] },
    { champion: 'Kaisa', kind: 'situational', links: ['Alistar', 'Nautilus'] },
  ] },
  { lane: 'SUPPORT', champion: 'Nautilus', irreplaceable: false, kind: 'situational', links: [], alternatives: [
    { champion: 'Alistar', kind: 'situational', links: [] }, { champion: 'Braum', kind: 'situational', links: [] },
  ] },
]
const comp = (over: Partial<DraftComposition> = {}): DraftComposition => ({
  id: 'c', groupId: 'g', opponentKey: null, name: 'Engage Orianna', note: null, active: true, position: 0, champions: lanes(),
  priorityBans: [], threats: [], updatedAt: '', updatedBy: null, ...over,
})

describe('answer library', () => {
  const lib = { threats: [parseThreatRow({ id: '1', group_id: 'g', champion: 'Azir', answers: [
    { champion: 'Orianna', kind: 'counter', synergies: [{ champion: 'JarvanIV', note: 'Shockwave' }, { champion: '<bad>' }] },
    { champion: "Kai'Sa", kind: 'counter' }, { champion: 'Zed', kind: 'weird' },
  ], note: null, updated_at: 't' })] }
  it('reads the answers and synergies of a threat, dropping what is not a Data Dragon key', () => {
    expect(answersOf(lib, 'Azir').map((a) => a.champion)).toEqual(['Orianna', 'Zed'])
    expect(answersOf(lib, 'Azir')[1].kind).toBe('counter')
    expect(synergiesOf(lib, 'Azir', 'Orianna').map((s) => s.champion)).toEqual(['JarvanIV'])
    expect(answersOf(lib, 'Ahri')).toEqual([])
  })
  it('refuses like the server', () => {
    expect(answersProblem('Azir', [{ champion: 'Azir', kind: 'counter', synergies: [] }])).toBe('SELF')
    expect(answersProblem('Azir', [{ champion: 'Zed', kind: 'counter', synergies: [] }, { champion: 'Zed', kind: 'ban', synergies: [] }])).toBe('DUPLICATE')
    expect(answersProblem('Azir', Array.from({ length: 9 }, (_, i) => ({ champion: `C${i}`, kind: 'counter' as const, synergies: [] })))).toBe('SIZE')
    expect(answersProblem('Azir', [{ champion: 'Zed', kind: 'counter', note: 'x'.repeat(201), synergies: [] }])).toBe('NOTE')
    expect(answersProblem('Azir', [{ champion: 'Zed', kind: 'counter', synergies: [{ champion: 'Zed' }] }])).toBe('SELF')
    expect(answersProblem('Azir', [{ champion: 'Zed', kind: 'counter', synergies: [] }])).toBeNull()
  })
  it('counts the threat lists that name a champion (« N adversaires »)', () => {
    const counts = threatListCounts([[{ champion: 'Azir' }, { champion: 'Azir' }], [{ champion: 'Azir' }, { champion: 'Viego' }]])
    expect(counts.get('Azir')).toBe(2)
    expect(counts.get('Viego')).toBe(1)
  })
})

describe('composition links', () => {
  it('a link counts both ways', () => {
    const c = comp()
    expect(isLinked(c, 'Braum', 'Jinx')).toBe(true)
    expect(partnersOf(c, 'Alistar').sort()).toEqual(['Jinx', 'Kaisa'])
    expect(linkedLanesOf(c, 'Nautilus')).toEqual(['ADC'])
  })
  it('an unchecked pair between two situational picks of linked lanes is incompatible, a flex pick never is', () => {
    const c = comp()
    expect(pairIncompatible(c, 'Jinx', 'Nautilus')).toBe(true)
    expect(pairIncompatible(c, 'Nautilus', 'Jinx')).toBe(true)
    expect(pairIncompatible(c, 'Kaisa', 'Braum')).toBe(true)
    expect(pairIncompatible(c, 'Jinx', 'Alistar')).toBe(false)
    expect(pairIncompatible(c, 'Ezreal', 'Braum')).toBe(false)
    expect(pairIncompatible(c, 'Jinx', 'Rakan')).toBe(false)
  })
  it('summarises « Jinx → Braum ou Alistar »', () => {
    expect(linkSummary(comp())).toEqual([{ champion: 'Jinx', partners: ['Braum', 'Alistar'] }, { champion: 'Kaisa', partners: ['Alistar', 'Nautilus'] }])
  })
  it('the room keeps active compositions, general or of this opponent, in the coach\'s order', () => {
    const list = [comp({ id: 'a', position: 2 }), comp({ id: 'b', opponentKey: 'kc', position: 1 }), comp({ id: 'c', opponentKey: 'g2' }), comp({ id: 'd', active: false })]
    expect(roomCompositions(list, 'kc').map((c) => c.id)).toEqual(['b', 'a'])
    expect(roomCompositions(list, null).map((c) => c.id)).toEqual(['a'])
  })
})

describe('composition rules (the server\'s refusals)', () => {
  const problem = (mutate: (l: CompLaneEntry[]) => void) => { const c = comp(); mutate(c.champions); return compositionProblem(c) }
  it('accepts the spec example', () => expect(compositionProblem(comp())).toBeNull())
  it('refuses each case of the end criterion', () => {
    expect(problem((l) => { l[1].irreplaceable = false; l[2].irreplaceable = false })).toBe('IRREPLACEABLES')
    expect(problem((l) => { l[0].alternatives.push({ champion: 'Sejuani', kind: 'flex', links: [] }) })).toBe('DUPLICATE')
    expect(problem((l) => { l[1].alternatives = [{ champion: 'Vi', kind: 'flex', links: [] }] })).toBe('IRREPLACEABLE_ALTERNATIVES')
    expect(problem((l) => { l[2].kind = 'situational' })).toBe('IRREPLACEABLE_SITUATIONAL')
    expect(problem((l) => { l[3].alternatives[1].links = [] })).toBe('SITUATIONAL_UNLINKED')
    expect(problem((l) => { l[3].alternatives[0].links = ['Braum'] })).toBe('FLEX_LINKED')
    expect(problem((l) => { l[3].alternatives[1].links = ['Braum', 'Ornn'] })).toBe('LINK_TO_FLEX')
    expect(problem((l) => { l[4].alternatives[1].links = ['Jinx'] })).toBe('PAIR_TWICE')
    expect(problem((l) => { l[3].alternatives[1].links = ['Braum', 'Rakan'] })).toBe('LINK_OUTSIDE')
    expect(problem((l) => { l[3].alternatives[1].links = ['Kaisa'] })).toBe('LINK_SAME_LANE')
  })
})

describe('composition edition', () => {
  it('checking a pair stores it once, unchecking removes it from both sides', () => {
    let l = setLinked(lanes(), 'Braum', 'Kaisa', true)
    expect(compositionProblem(comp({ champions: l }))).toBeNull()
    expect(isLinked(comp({ champions: l }), 'Kaisa', 'Braum')).toBe(true)
    l = setLinked(l, 'Jinx', 'Braum', false)
    expect(isLinked(comp({ champions: l }), 'Braum', 'Jinx')).toBe(false)
  })
  it('a pick turned flex loses its links both ways', () => {
    const l = setPickKind(lanes(), 'Alistar', 'flex')
    expect(partnersOf(comp({ champions: l }), 'Alistar')).toEqual([])
    expect(l[3].alternatives[1].links).toEqual(['Braum'])
  })
  it('an irreplaceable loses its alternatives and becomes flex', () => {
    const l = setIrreplaceable(lanes(), 'ADC', true)
    expect(l[3]).toMatchObject({ irreplaceable: true, kind: 'flex', alternatives: [] })
    expect(partnersOf(comp({ champions: l }), 'Braum')).toEqual([])
  })
  it('removing a starter promotes its first alternative, and drops the links to it', () => {
    const l = removePick(lanes(), 'Nautilus')
    expect(l[4].champion).toBe('Alistar')
    expect(l[3].alternatives[2].links).toEqual(['Alistar'])
  })
  it('adds the starter of an empty lane, then alternatives', () => {
    const l = addPick(addPick(emptyLanes(), 'TOP', 'Ornn'), 'TOP', 'Jax')
    expect(l[0]).toMatchObject({ champion: 'Ornn', alternatives: [{ champion: 'Jax', kind: 'flex', links: [] }] })
  })
  it('parses a row in lane order', () => {
    const row = { id: 'x', group_id: 'g', name: 'n', active: true, champions: [...lanes()].reverse(), priority_bans: [{ champion: 'Azir' }], threats: [] }
    expect(parseCompositionRow(row).champions.map((e) => e.lane)).toEqual(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
  })
})
