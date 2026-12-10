import { describe, it, expect } from 'vitest'
import { BACKGROUNDS, backgroundsFor, defaultDim, isBackgroundId } from '../../src/lib/backgroundCatalog'
import { appearanceVars, sanitizeAppearance, DEFAULT_APPEARANCE } from '../../src/lib/appearance'
import { PALETTE_IDS } from '../../src/lib/themeV4'
import { PROFILE_BANNERS, sanitizeProfile } from '../../src/lib/profile'
import { readDesign } from '../../src/components/lft/lftDraft'

describe('background catalog (06/12)', () => {
  it('ships the old and the Midjourney backgrounds with a full image and a thumbnail', () => {
    const ids = BACKGROUNDS.map((b) => b.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['swirl', 'abysse', 'ecarlate', 'braise', 'fracture', 'cendre-or', 'cendre-or-2', 'arene-2', 'mocha', 'latte', 'solar-dark-4', 'dracula', 'kanagawa', 'everforest', 'rosepine-2', 'obsidian-2']) expect(ids).toContain(id)
    for (const b of BACKGROUNDS) {
      // Stored in group_members.profile_banner, whose check is ^[a-z0-9_-]{1,32}$.
      expect(b.id).toMatch(/^[a-z0-9_-]{1,32}$/)
      expect(b.full).toBeTruthy()
      expect(b.thumb).toBeTruthy()
      if (b.palette) expect(PALETTE_IDS).toContain(b.palette)
    }
  })

  it("puts the palette's own backgrounds first and keeps every other one", () => {
    const { suggested, others } = backgroundsFor('solar-dark')
    expect(suggested.map((b) => b.id)).toEqual(['solar-dark', 'solar-dark-2', 'solar-dark-3', 'solar-dark-4'])
    expect(suggested.length + others.length).toBe(BACKGROUNDS.length)
    expect(backgroundsFor(null).suggested).toEqual([])
  })

  it('fades a light picture instead of darkening it', () => {
    const latte = BACKGROUNDS.find((b) => b.id === 'latte')!
    expect(latte.light).toBe(true)
    expect(defaultDim(latte, true)).toBeLessThan(defaultDim(latte, false))
    const v = appearanceVars({ ...DEFAULT_APPEARANCE, imageOn: true, imageId: 'latte', dim: 55 })
    expect(v['--app-bg-brightness']).toBe('1')
    expect(v['--app-bg-veil']).toContain('var(--ground) 55%')
    const dark = appearanceVars({ ...DEFAULT_APPEARANCE, imageOn: true, imageId: 'mocha', dim: 80 })
    expect(dark['--app-bg-brightness']).toBe('0.2')
    expect(dark['--app-bg-veil']).toBe('transparent')
  })

  it('accepts every catalog id in the three places', () => {
    expect(sanitizeAppearance({ imageId: 'kanagawa' }).imageId).toBe('kanagawa')
    expect(sanitizeAppearance({ imageId: 'constructor' }).imageId).toBe(DEFAULT_APPEARANCE.imageId)
    expect(PROFILE_BANNERS.some((b) => b.id === 'obsidian-2')).toBe(true)
    expect(sanitizeProfile({ bannerId: 'rosepine-2' }).bannerId).toBe('rosepine-2')
    expect(readDesign({ backdrop: { kind: 'ascend', ascend: 'dracula' } }).backdrop.ascend).toBe('dracula')
    expect(readDesign({ backdrop: { kind: 'ascend', ascend: 'hero' } }).backdrop.ascend).toBe('hero')
    expect(readDesign({ backdrop: { kind: 'ascend', ascend: 'nope' } }).backdrop.ascend).toBe('swirl-1')
    expect(isBackgroundId('latte')).toBe(true)
  })
})
