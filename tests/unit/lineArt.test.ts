import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { crestFor } from '../../src/components/art/LineArt'
import { levelToCelebrate } from '../../src/components/art/LevelUpDialog'

const ART = path.resolve(__dirname, '../../src/assets/art')

describe('line art (06/12 second Midjourney batch)', () => {
  it('ships every picto, medallion, crest and the burst as small webp masks', () => {
    const ids = [
      'empty-games', 'empty-moments', 'empty-tournament', 'empty-tasks', 'empty-team', 'empty-search', 'empty-offline',
      ...['combat', 'vision', 'economie', 'defense', 'couronne', 'serie', 'regularite', 'precision', 'rotations'].map((m) => `medal-${m}`),
      'crest-bouclier', 'crest-chevron', 'crest-losange', 'crest-tour', 'crest-cercle', 'crest-hexagone',
    ]
    for (const id of ids) {
      const f = path.join(ART, `${id}.webp`)
      expect(fs.existsSync(f), id).toBe(true)
      expect(fs.statSync(f).size).toBeLessThan(40_000)
    }
    expect(fs.existsSync(path.join(ART, 'levelup-burst.webp'))).toBe(true)
    expect(fs.readdirSync(ART).every((f) => f.endsWith('.webp'))).toBe(true)
  })

  it('gives a team the same crest every time, and spreads teams over the six shapes', () => {
    expect(crestFor('Kryptos')).toEqual(crestFor('  kryptos '))
    const shapes = new Set(['Kryptos', 'Obsidian Five', 'Team Poro', 'KCB Academy', 'Nova', 'Vortex', 'Aegis', 'Lynx', 'Orbit', 'Quartz'].map((n) => crestFor(n).id))
    expect(shapes.size).toBeGreaterThanOrEqual(4)
  })

  it('celebrates a level only when it rises past the one already shown (first run records it silently)', () => {
    const m = new Map<string, string>()
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    expect(levelToCelebrate(st, 'u', 7)).toBeNull()
    expect(levelToCelebrate(st, 'u', 7)).toBeNull()
    expect(levelToCelebrate(st, 'u', 8)).toBe(8)
    expect(levelToCelebrate(st, 'u', 8)).toBeNull()
    expect(levelToCelebrate(st, 'other', 3)).toBeNull()
  })
})
