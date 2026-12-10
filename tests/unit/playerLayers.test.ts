import { describe, it, expect } from 'vitest'
import {
  DEFAULT_LAYERS, FADED_OPACITY, LAYERS_STORAGE_KEY, activeFilterCount, groupMarkers, pillLeft, layerOfEvent, layerOfMistake,
  markerOpacity, objectivesState, parseLayers, readLayers, rowOfLayer, sameLayers, saveLayers, toggleAllObjectives,
  DEFAULT_PANEL_PREFS, parsePanelPrefs, readPanelPrefs, savePanelPrefs,
} from '../../src/lib/playerLayers'

function memoryStore() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

// DECISIONS 21/11 (« Un seul lecteur vidéo », « Filtres »), spec DESIGN_STATE § 19.
describe('review player layers', () => {
  it('shows only my notes and the micro-review by default, and remembers the filters', () => {
    const s = memoryStore()
    expect(readLayers(s)).toEqual(DEFAULT_LAYERS)
    expect(activeFilterCount(DEFAULT_LAYERS)).toBe(3)
    saveLayers({ ...DEFAULT_LAYERS, deaths: true }, s)
    expect(readLayers(s).deaths).toBe(true)
    s.setItem(LAYERS_STORAGE_KEY, '{bad')
    expect(readLayers(s)).toEqual(DEFAULT_LAYERS)
  })

  it('reads the synced user setting (object or JSON), else nothing', () => {
    expect(parseLayers({ notes: false, baron: true, zz: 1 })).toMatchObject({ notes: false, microReview: true, baron: true })
    expect(parseLayers(JSON.stringify({ deaths: true }))?.deaths).toBe(true)
    expect(parseLayers(null)).toBeNull()
    expect(parseLayers('{bad')).toBeNull()
    expect(parseLayers([1])).toBeNull()
    expect(sameLayers(DEFAULT_LAYERS, { ...DEFAULT_LAYERS })).toBe(true)
    expect(sameLayers(DEFAULT_LAYERS, { ...DEFAULT_LAYERS, fights: true })).toBe(false)
  })

  it('reads the panel layout setting (hidden, side), defaults otherwise', () => {
    expect(parsePanelPrefs({ hidden: true, side: 'left', zz: 1 })).toEqual({ hidden: true, side: 'left' })
    expect(parsePanelPrefs(JSON.stringify({ side: 'up' }))).toEqual({ hidden: false, side: 'right' })
    expect(parsePanelPrefs(null)).toBeNull()
    const s = memoryStore()
    expect(readPanelPrefs(s)).toEqual(DEFAULT_PANEL_PREFS)
    savePanelPrefs({ hidden: true, side: 'left' }, s)
    expect(readPanelPrefs(s)).toEqual({ hidden: true, side: 'left' })
  })

  it('reads a choice saved before the per-type objectives', () => {
    const s = memoryStore()
    s.setItem(LAYERS_STORAGE_KEY, JSON.stringify({ notes: true, microReview: false, objectives: true }))
    const l = readLayers(s)
    expect(l.microReview).toBe(false)
    expect(objectivesState(l)).toBe('all')
  })

  it('« Objectifs · tous » is a tri-state box', () => {
    expect(objectivesState(DEFAULT_LAYERS)).toBe('none')
    const some = { ...DEFAULT_LAYERS, baron: true }
    expect(objectivesState(some)).toBe('some')
    expect(objectivesState(toggleAllObjectives(some))).toBe('all')
    expect(objectivesState(toggleAllObjectives(toggleAllObjectives(some)))).toBe('none')
  })

  it('sorts events and mistakes into layers and rows', () => {
    expect(layerOfEvent({ type: 'death', isPlayer: true })).toBe('deaths')
    expect(layerOfEvent({ type: 'death', isPlayer: false })).toBe('fights')
    expect(layerOfEvent({ type: 'kill', isPlayer: true })).toBe('fights')
    expect(layerOfEvent({ type: 'dragon', isPlayer: false })).toBe('dragon')
    expect(layerOfEvent({ type: 'voidgrub', isPlayer: false })).toBe('grubs')
    expect(layerOfEvent({ type: 'plate', isPlayer: true })).toBe('turrets')
    expect(layerOfMistake({ autoDetected: true })).toBe('mistakes')
    expect(layerOfMistake({ autoDetected: false })).toBe('notes')
    expect(rowOfLayer('deaths')).toBe('self')
    expect(rowOfLayer('baron')).toBe('game')
    expect(activeFilterCount({ ...DEFAULT_LAYERS, mistakes: true }, { hideMistakes: true })).toBe(2)
  })

  it('fades the markers outside the micro-review window to 32 %', () => {
    expect(markerOpacity(100, null)).toBe(1)
    expect(markerOpacity(100, { start: 90, end: 120 })).toBe(1)
    expect(markerOpacity(200, { start: 90, end: 120 })).toBe(FADED_OPACITY)
  })

  it('groups by fixed windows: 2 glyphs by priority and a counter, at the window centre (final check F-3)', () => {
    // 1000 s on 1000 px: 1 s = 1 px; windows of 26 px, widened to the widest pill.
    const g = groupMarkers([
      { time: 500, layer: 'turrets' as const }, { time: 510, layer: 'baron' as const }, { time: 520, layer: 'dragon' as const },
      { time: 700, layer: 'notes' as const }, { time: 900, layer: 'notes' as const },
    ], 1000, 1000)
    expect(g.map((x) => [x.count, x.glyphs])).toEqual([[3, ['baron', 'dragon']], [1, ['notes']], [1, ['notes']]])
    expect(g[0].time).toBeGreaterThan(480)
    expect(g[0].time).toBeLessThan(560)
  })

  it('never chains: an even stream of markers stays many pills, never one', () => {
    // A fight-heavy game: 211 markers, one every 9 s, over 31 min on a 700 px bar.
    const items = Array.from({ length: 211 }, (_, i) => ({ time: i * 9, layer: 'fights' as const }))
    const g = groupMarkers(items, 1890, 700)
    expect(g.length).toBeGreaterThan(10)
    expect(g.reduce((n, x) => n + x.count, 0)).toBe(211)
    expect(Math.max(...g.map((x) => x.count))).toBeLessThan(40)
  })

  it('two pills never overlap: each fits its window', () => {
    const items = Array.from({ length: 120 }, (_, i) => ({ time: (i * 37) % 1800, layer: (['fights', 'dragon', 'deaths', 'baron'] as const)[i % 4] }))
    const g = groupMarkers(items, 1800, 1024)
    const px = (t: number) => (t / 1800) * 1024
    for (let i = 1; i < g.length; i++) expect(px(g[i].time) - px(g[i - 1].time)).toBeGreaterThanOrEqual((g[i].widthPx + g[i - 1].widthPx) / 2)
  })

  it('keeps a pill inside the bar (pillLeft)', () => {
    expect(pillLeft(0, 52)).toBe('clamp(26px, 0%, calc(100% - 26px))')
  })
})
