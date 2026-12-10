import { describe, expect, it } from 'vitest'
import {
  COMPLETENESS_MAX, boardTiles, canTakeSkill, guideHost, guideUrl, normalizeSkillOrder, skillPriority, type SkillKey, completeness, emptyContent, isPlaceholder, matchupSheetMissing, emptyFilter, filterBoard, groupPagesByKeystone, isContentEmpty, keystonesOf,
  laneFromPosition, lcuPageBody, normalizeContent, normalizeRunePage, parsePerkIds, parseRunesReforged, perkNameMap,
  pickChampSelectPage, runeIconUrl, runePageProblem, verdictSpread, LCU_PAGE_PREFIX, MATCHUP_LIMITS,
  type MatchupRow, type RunePageRow,
} from '../../src/lib/matchupBoardCore'

/** A small tree shaped like Data Dragon's runesReforged.json: two styles, keystones in slot 0. */
const RAW = [
  { id: 8000, key: 'Precision', icon: 'perk-images/Styles/7201_Precision.png', name: 'Précision', slots: [
    { runes: [{ id: 8005, key: 'PressTheAttack', icon: 'p/pta.png', name: 'Attaque soutenue' }, { id: 8010, key: 'Conqueror', icon: 'p/conq.png', name: 'Conquérant' }] },
    { runes: [{ id: 9111, key: 'Triumph', icon: 'p/t.png', name: 'Triomphe' }, { id: 8009, key: 'PresenceOfMind', icon: 'p/pom.png', name: 'Présence d’esprit' }] },
    { runes: [{ id: 9104, key: 'LegendAlacrity', icon: 'p/la.png', name: 'Légende : alacrité' }, { id: 9105, key: 'LegendHaste', icon: 'p/lh.png', name: 'Légende : hâte' }] },
    { runes: [{ id: 8299, key: 'LastStand', icon: 'p/ls.png', name: 'Baroud d’honneur' }, { id: 8014, key: 'CoupDeGrace', icon: 'p/cdg.png', name: 'Coup de grâce' }] },
  ] },
  { id: 8400, key: 'Resolve', icon: 'perk-images/Styles/7204_Resolve.png', name: 'Volonté', slots: [
    { runes: [{ id: 8437, key: 'GraspOfTheUndying', icon: 'r/grasp.png', name: 'Poigne de l’immortel' }] },
    { runes: [{ id: 8446, key: 'Demolish', icon: 'r/d.png', name: 'Démolition' }] },
    { runes: [{ id: 8444, key: 'SecondWind', icon: 'r/sw.png', name: 'Second souffle' }] },
    { runes: [{ id: 8451, key: 'Overgrowth', icon: 'r/o.png', name: 'Surcroissance' }] },
  ] },
  { id: 1, key: 'Broken', name: 'no slots', icon: 'x' },
]
const styles = parseRunesReforged(RAW)

const conqPage = (o: Partial<RunePageRow> = {}): RunePageRow => ({
  id: 'p1', name: 'Conq standard', champion: 'Aatrox', lane: 'top', primaryStyleId: 8000, subStyleId: 8400,
  perkIds: [8010, 9111, 9104, 8299, 8446, 8444, 5008, 5008, 5011], keystoneId: 8010, note: '', updatedAt: '2026-12-01T10:00:00.000Z', ...o,
})
const row = (o: Partial<MatchupRow> = {}): MatchupRow => ({
  id: 'm-' + (o.opponent ?? 'Darius'), champion: 'Aatrox', lane: 'top', opponent: 'Darius', verdict: null, runePageId: null,
  content: emptyContent(), updatedAt: '2026-12-01T10:00:00.000Z', ...o,
})

describe('lanes', () => {
  it('maps the LCU assigned position to a lane', () => {
    expect(laneFromPosition('TOP')).toBe('top')
    expect(laneFromPosition('jungle')).toBe('jgl')
    expect(laneFromPosition('MIDDLE')).toBe('mid')
    expect(laneFromPosition('bottom')).toBe('adc')
    expect(laneFromPosition('UTILITY')).toBe('supp')
    expect(laneFromPosition('')).toBeNull()
    expect(laneFromPosition(undefined)).toBeNull()
  })
})

describe('normalizeContent', () => {
  it('reads stored JSON and drops unknown keys', () => {
    const c = normalizeContent(JSON.stringify({ recap: 'Respect lvl 2', hacked: 1, build: { start: 'Doran', x: 2 } }))
    expect(c.recap).toBe('Respect lvl 2')
    expect(c.build).toEqual({ start: 'Doran', core: '', situational: '' })
    expect((c as unknown as Record<string, unknown>).hacked).toBeUndefined()
  })
  it('never throws on garbage', () => {
    expect(normalizeContent('{bad json')).toEqual(emptyContent())
    expect(normalizeContent(null)).toEqual(emptyContent())
    expect(normalizeContent([1, 2])).toEqual(emptyContent())
  })
  it('caps lengths and counts, and keeps the recap on one line', () => {
    const c = normalizeContent({
      recap: 'a\nb'.repeat(200), trades: 'x'.repeat(5000),
      timings: Array.from({ length: 30 }, (_, i) => ({ at: `lvl ${i}`, kind: 'level', who: 'them', note: '' })),
      spells: [{ slot: 'Z', cd: '8s', note: 'unknown slot' }, { slot: 'E', cd: '', note: '' }],
    })
    expect(c.recap.length).toBeLessThanOrEqual(MATCHUP_LIMITS.recap)
    expect(c.recap).not.toContain('\n')
    expect(c.trades.length).toBe(MATCHUP_LIMITS.text)
    expect(c.timings).toHaveLength(MATCHUP_LIMITS.timings)
    // « lvl 0 » is no level (1-18): the label stays, no level is read from it.
    expect(c.timings[0]).toEqual({ at: 'lvl 0', kind: 'level', who: 'them', note: '', level: null, itemId: null, endLevel: null })
    expect(c.timings[1].level).toBe(1)
    // An unknown slot falls back to Q; an empty spell is dropped.
    expect(c.spells).toEqual([{ slot: 'Q', cd: '8s', note: 'unknown slot' }])
  })
  it('reads the sheet columns: early prio, level 6, general thoughts', () => {
    const c = normalizeContent({ earlyPrio: 'me', lvl6: 'nope', lvl6Note: 'his R\nwins', general: 'Play around jungler' })
    expect(c).toMatchObject({ earlyPrio: 'me', lvl6: null, lvl6Note: 'his R wins', general: 'Play around jungler' })
    expect(isContentEmpty({ ...emptyContent(), earlyPrio: 'them' })).toBe(false)
    expect(completeness(row({ content: { ...emptyContent(), lvl6: 'even' } }))).toBe(1)
  })
  it('defaults unknown timing kinds and owners', () => {
    expect(normalizeContent({ timings: [{ at: '6', kind: 'nope', who: 'x' }] }).timings[0]).toMatchObject({ kind: 'level', who: 'me' })
  })
})

describe('completeness and emptiness', () => {
  it('counts the six parts of a card', () => {
    expect(completeness(row())).toBe(0)
    const full = row({
      runePageId: 'p1',
      content: { ...emptyContent(), recap: 'r', build: { start: 's', core: '', situational: '' }, trades: 't', timings: [{ at: '3', kind: 'level', who: 'me', note: '', level: 3, itemId: null, endLevel: null }], never: 'n' },
    })
    expect(completeness(full)).toBe(COMPLETENESS_MAX)
    expect(isContentEmpty(emptyContent())).toBe(true)
    expect(isContentEmpty({ ...emptyContent(), watch: 'Ghost' })).toBe(false)
  })
})

describe('filterBoard', () => {
  const pages = [conqPage(), conqPage({ id: 'p2', perkIds: [8437, 8446, 8444, 8451, 9111, 9104, 5008, 5008, 5011], keystoneId: 8437, primaryStyleId: 8400, subStyleId: 8000 })]
  const rows = [
    row({ opponent: 'Darius', verdict: 'counter', runePageId: 'p2' }),
    row({ opponent: 'Teemo', verdict: 'favorable', runePageId: 'p1', content: { ...emptyContent(), recap: 'Zone the blind' } }),
    row({ opponent: 'Fiora', verdict: 'skill' }),
    row({ opponent: 'Sion' }),
  ]
  const names: Record<string, string> = { Darius: 'Darius', Teemo: 'Teemo', Fiora: 'Fiora', Sion: 'Sion' }
  it('sorts counter first, cards without a verdict last', () => {
    expect(filterBoard(rows, emptyFilter(), pages, (k) => names[k]).map((r) => r.opponent)).toEqual(['Darius', 'Fiora', 'Teemo', 'Sion'])
  })
  it('searches the opponent and the recap, accents and case ignored', () => {
    expect(filterBoard(rows, { ...emptyFilter(), search: 'fio' }, pages).map((r) => r.opponent)).toEqual(['Fiora'])
    expect(filterBoard(rows, { ...emptyFilter(), search: 'BLÌND' }, pages).map((r) => r.opponent)).toEqual(['Teemo'])
  })
  it('filters by verdicts and by keystone', () => {
    expect(filterBoard(rows, { ...emptyFilter(), verdicts: ['counter', 'skill'] }, pages).map((r) => r.opponent)).toEqual(['Darius', 'Fiora'])
    expect(filterBoard(rows, { ...emptyFilter(), keystoneId: 8437 }, pages).map((r) => r.opponent)).toEqual(['Darius'])
  })
  it('hides blank cards when asked', () => {
    expect(filterBoard(rows, { ...emptyFilter(), filledOnly: true }, pages).map((r) => r.opponent)).not.toContain('Sion')
  })
  it('counts the verdicts', () => {
    expect(verdictSpread(rows)).toEqual({ free: 0, favorable: 1, skill: 1, hard: 0, counter: 1, none: 1 })
  })
})

describe('rune tree', () => {
  it('parses runesReforged and drops a malformed style', () => {
    expect(styles.map((s) => s.id)).toEqual([8000, 8400])
    expect(styles[0].slots).toHaveLength(4)
  })
  it('lists the keystones style by style', () => {
    expect(keystonesOf(styles).map((k) => [k.id, k.styleId])).toEqual([[8005, 8000], [8010, 8000], [8437, 8400]])
  })
  it('builds icon URLs on Data Dragon', () => {
    expect(runeIconUrl('/perk-images/x.png')).toBe('https://ddragon.leagueoflegends.com/cdn/img/perk-images/x.png')
  })
  it('names runes, styles and shards', () => {
    const m = perkNameMap(styles, (k) => `shard:${k}`)
    expect(m.get(8010)).toBe('Conquérant')
    expect(m.get(8400)).toBe('Volonté')
    expect(m.get(5011)).toBe('shard:health')
  })
})

describe('runePageProblem', () => {
  it('accepts a valid page', () => expect(runePageProblem(conqPage(), styles)).toBeNull())
  it('refuses a keystone outside the primary style', () => {
    expect(runePageProblem(conqPage({ perkIds: [8437, 9111, 9104, 8299, 8446, 8444, 5008, 5008, 5011] }), styles)).toBe('keystone')
  })
  it('refuses the same style twice', () => expect(runePageProblem(conqPage({ subStyleId: 8000 }), styles)).toBe('styles'))
  it('refuses a primary rune from the wrong slot', () => {
    expect(runePageProblem(conqPage({ perkIds: [8010, 9104, 9111, 8299, 8446, 8444, 5008, 5008, 5011] }), styles)).toBe('primary')
  })
  it('refuses two secondary runes of the same slot', () => {
    expect(runePageProblem(conqPage({ perkIds: [8010, 9111, 9104, 8299, 8446, 8446, 5008, 5008, 5011] }), styles)).toBe('secondary')
  })
  it('refuses a shard in the wrong row', () => {
    expect(runePageProblem(conqPage({ perkIds: [8010, 9111, 9104, 8299, 8446, 8444, 5011, 5008, 5011] }), styles)).toBe('shards')
  })
  it('refuses an empty name and a bad champion key', () => {
    expect(runePageProblem(conqPage({ name: '  ' }), styles)).toBe('name')
    expect(runePageProblem(conqPage({ champion: "Aatrox'" }), styles)).toBe('champion')
  })
  it('normalizes free fields', () => {
    const n = normalizeRunePage({ ...conqPage(), name: '  Conq\nfull  ', champion: 'bad key!', lane: 'bot' as never })
    expect(n).toMatchObject({ name: 'Conq full', champion: null, lane: null })
  })
  it('reads stored perk ids strictly', () => {
    expect(parsePerkIds('[1,2,3,4,5,6,7,8,9]')).toHaveLength(9)
    expect(parsePerkIds('[1,2]')).toEqual([])
    expect(parsePerkIds('nope')).toEqual([])
  })
})

describe('groupPagesByKeystone', () => {
  it('puts each page under its keystone, newest first, and keeps orphans apart', () => {
    const pages = [
      conqPage({ id: 'old', updatedAt: '2026-11-01T00:00:00.000Z' }),
      conqPage({ id: 'new', updatedAt: '2026-12-05T00:00:00.000Z' }),
      conqPage({ id: 'grasp', keystoneId: 8437 }),
      conqPage({ id: 'gone', keystoneId: 9923 }),
    ]
    const g = groupPagesByKeystone(pages, styles)
    expect(g.groups.map((x) => [x.keystone.id, x.pages.map((p) => p.id)])).toEqual([[8005, []], [8010, ['new', 'old']], [8437, ['grasp']]])
    expect(g.orphans.map((p) => p.id)).toEqual(['gone'])
  })
})

describe('client import', () => {
  it('prefixes the page name, strips odd characters and caps at 25', () => {
    const b = lcuPageBody(conqPage({ name: 'Conq <script> vs tanks très long' }))
    expect(b.name.startsWith(LCU_PAGE_PREFIX)).toBe(true)
    expect(b.name).not.toContain('<')
    expect(b.name.length).toBeLessThanOrEqual(25)
    expect(b).toMatchObject({ primaryStyleId: 8000, subStyleId: 8400, current: true })
    expect(b.selectedPerkIds).toHaveLength(9)
  })

  it('picks the matchup page when exactly one shown enemy has one', () => {
    const pages = [conqPage({ id: 'lane', updatedAt: '2026-12-09T00:00:00.000Z' }), conqPage({ id: 'vsDarius' })]
    const rows = [row({ opponent: 'Darius', runePageId: 'vsDarius' }), row({ opponent: 'Teemo' })]
    expect(pickChampSelectPage('Aatrox', 'top', ['Darius', 'Lux'], rows, pages)).toMatchObject({ reason: 'matchup', opponent: 'Darius', page: { id: 'vsDarius' } })
  })
  it('falls back to the lane page when two enemies point at different pages', () => {
    const pages = [conqPage({ id: 'lane', updatedAt: '2026-12-09T00:00:00.000Z' }), conqPage({ id: 'a' }), conqPage({ id: 'b' })]
    const rows = [row({ opponent: 'Darius', runePageId: 'a' }), row({ opponent: 'Teemo', runePageId: 'b' })]
    expect(pickChampSelectPage('Aatrox', 'top', ['Darius', 'Teemo'], rows, pages)).toMatchObject({ reason: 'lane', page: { id: 'lane' } })
  })
  it('falls back to any page of the champion, then to nothing', () => {
    const pages = [conqPage({ id: 'mid', lane: 'mid' })]
    expect(pickChampSelectPage('Aatrox', 'top', [], [], pages)).toMatchObject({ reason: 'champion', page: { id: 'mid' } })
    expect(pickChampSelectPage('Garen', 'top', [], [], pages)).toBeNull()
  })
})

describe('boardTiles (pre-filled board)', () => {
  const champions = [{ key: 'Aatrox' }, { key: 'Darius' }, { key: 'Garen' }, { key: 'Lux' }, { key: 'Neeko' }]
  it('adds an empty tile per lane champion without a card, never the champion itself', () => {
    const tiles = boardTiles([row({ opponent: 'Darius', verdict: 'counter' })], 'Aatrox', 'top', champions)
    expect(tiles.map((r) => [r.opponent, isPlaceholder(r)])).toEqual([['Darius', false], ['Garen', true]])
  })
  it('keeps an off-lane card the player added (Neeko top)', () => {
    const tiles = boardTiles([row({ opponent: 'Neeko' })], 'Aatrox', 'top', champions)
    expect(tiles.map((r) => r.opponent)).toEqual(['Neeko', 'Darius', 'Garen'])
  })
  it('puts the tiles to fill last and hides them under a filter', () => {
    const tiles = boardTiles([row({ opponent: 'Neeko' })], 'Aatrox', 'top', champions)
    expect(filterBoard(tiles, emptyFilter(), []).map((r) => r.opponent)).toEqual(['Neeko', 'Darius', 'Garen'])
    expect(filterBoard(tiles, { ...emptyFilter(), filledOnly: true }, []).map((r) => r.opponent)).toEqual([])
    expect(filterBoard(tiles, { ...emptyFilter(), search: 'gar' }, []).map((r) => r.opponent)).toEqual(['Garen'])
  })
})

describe('matchupSheetMissing (fill offer in review)', () => {
  it('offers when the matchup is known and the card is missing or empty', () => {
    expect(matchupSheetMissing('top', 'Darius', null)).toBe(true)
    expect(matchupSheetMissing('top', 'Darius', row())).toBe(true)
  })
  it('not when the card has anything, or the matchup is unknown', () => {
    expect(matchupSheetMissing('top', 'Darius', row({ verdict: 'hard' }))).toBe(false)
    expect(matchupSheetMissing('top', 'Darius', row({ runePageId: 'p1' }))).toBe(false)
    expect(matchupSheetMissing('top', 'Darius', row({ content: { ...emptyContent(), recap: 'x' } }))).toBe(false)
    expect(matchupSheetMissing(null, 'Darius', null)).toBe(false)
    expect(matchupSheetMissing('top', null, null)).toBe(false)
  })
})

describe('guides (links, nothing copied)', () => {
  it('keeps https links only, three at most, no duplicates', () => {
    const c = normalizeContent({ guides: ['https://www.mobafire.com/league-of-legends/build/jax', 'http://u.gg/x', 'javascript:alert(1)', 'https://user:pw@evil.io/', 'https://www.mobafire.com/league-of-legends/build/jax', 'https://u.gg/lol/champions/jax/build', 'https://op.gg/x', 'https://lolalytics.com/x'] })
    expect(c.guides).toEqual(['https://www.mobafire.com/league-of-legends/build/jax', 'https://u.gg/lol/champions/jax/build', 'https://op.gg/x'])
    expect(guideUrl('not a url')).toBeNull()
    expect(guideHost('https://www.mobafire.com/a')).toBe('mobafire.com')
  })
})

describe('skill order', () => {
  const STD: SkillKey[] = ['Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'E', 'Q', 'E', 'R', 'E', 'E', 'W', 'W', 'R', 'W', 'W']
  it('keeps a valid 18-level order and reads its priority', () => {
    expect(normalizeSkillOrder(STD)).toEqual(STD)
    expect(skillPriority(STD)).toEqual(['Q', 'E', 'W'])
    expect(normalizeSkillOrder('Q E W Q Q R')).toEqual(['Q', 'E', 'W', 'Q', 'Q', 'R'])
  })
  it('stops at the first level that breaks the rules', () => {
    expect(normalizeSkillOrder(['R'])).toEqual([])
    expect(normalizeSkillOrder(['Q', 'Q'])).toEqual(['Q'])
    expect(normalizeSkillOrder(['Q', 'W', 'E', 'Q', 'R'])).toEqual(['Q', 'W', 'E', 'Q'])
    expect(normalizeSkillOrder(['Q', 'X', 'W'])).toEqual(['Q'])
  })
  it('knows when a spell can be taken', () => {
    expect(canTakeSkill([], 'R', 1)).toBe(false)
    expect(canTakeSkill(['Q', 'W', 'E', 'Q', 'Q'], 'R', 6)).toBe(true)
    expect(canTakeSkill(['Q', 'W', 'E', 'Q', 'Q', 'R'], 'R', 7)).toBe(false)
    expect(canTakeSkill(['Q', 'W', 'E'], 'Q', 4)).toBe(true)
    expect(canTakeSkill(['Q', 'W', 'E', 'Q'], 'Q', 5)).toBe(true)
    expect(canTakeSkill(['Q', 'W', 'Q'], 'Q', 4)).toBe(false)
  })
  it('a partial order still gives a priority (points, then first taken)', () => {
    expect(skillPriority(['E', 'Q', 'W'])).toEqual(['E', 'Q', 'W'])
    expect(skillPriority(['Q', 'E', 'W', 'E'])).toEqual(['E', 'Q', 'W'])
    expect(skillPriority([])).toEqual([])
  })
})
