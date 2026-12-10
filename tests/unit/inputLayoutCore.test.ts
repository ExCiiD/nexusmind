import { describe, expect, it } from 'vitest'
import {
  DEFAULT_OVERLAY_PREFS, MAX_KEYS, PRESET_KEYS, addKey, detectKeyboardLayout, gridSize, isKeyboardCode, keyLabel, keysOf,
  nearestCorner, normalizeOverlayPrefs, removeKey, remapKey,
} from '../../src/lib/inputLayoutCore'

describe('layouts', () => {
  it('labels the same physical keys for QWERTY and AZERTY', () => {
    const row = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT']
    expect(row.map((c) => keyLabel(c, 'qwerty')).join('')).toBe('QWERT')
    expect(row.map((c) => keyLabel(c, 'azerty')).join('')).toBe('AZERT')
    expect(keyLabel('KeyA', 'azerty')).toBe('Q')
    expect(keyLabel('KeyZ', 'azerty')).toBe('W')
    expect(keyLabel('Digit4', 'azerty')).toBe('4')
    expect(keyLabel('ShiftLeft', 'qwerty')).toBe('SHIFT')
    expect(keyLabel('Space', 'qwerty')).toBe('')
    expect(keyLabel('F5', 'qwerty')).toBe('F5')
  })

  it('detects the system layout from the keyboard map, then the language', () => {
    expect(detectKeyboardLayout('a', 'en-US')).toBe('azerty')
    expect(detectKeyboardLayout('q', 'fr-FR')).toBe('qwerty')
    expect(detectKeyboardLayout(null, 'fr-FR')).toBe('azerty')
    expect(detectKeyboardLayout(null, 'fr')).toBe('azerty')
    expect(detectKeyboardLayout(null, 'fr-CA')).toBe('qwerty')
    expect(detectKeyboardLayout(undefined, 'en-GB')).toBe('qwerty')
  })

  it('has the reference set in the preset', () => {
    const codes = PRESET_KEYS.map((k) => k.code)
    for (const c of ['Digit1', 'Digit6', 'Tab', 'KeyQ', 'KeyT', 'KeyA', 'KeyG', 'ShiftLeft', 'KeyZ', 'KeyB', 'ControlLeft', 'AltLeft', 'Space']) {
      expect(codes).toContain(c)
    }
    expect(new Set(codes).size).toBe(codes.length)
    const g = gridSize(PRESET_KEYS)
    expect(g.h).toBe(5)
    expect(g.w).toBeGreaterThan(6)
  })
})

describe('remap', () => {
  const keys = keysOf(DEFAULT_OVERLAY_PREFS)

  it('replaces the clicked key with the one pressed', () => {
    const next = remapKey(keys, 'KeyT', 'KeyP')
    expect(next.find((k) => k.id === 'KeyT')?.code).toBe('KeyP')
    expect(next.length).toBe(keys.length)
  })

  it('swaps when the pressed key is already shown', () => {
    const next = remapKey(keys, 'KeyQ', 'KeyW')
    expect(next.find((k) => k.id === 'KeyQ')?.code).toBe('KeyW')
    expect(next.find((k) => k.id === 'KeyW')?.code).toBe('KeyQ')
  })

  it('ignores mouse codes, unknown slots and junk', () => {
    expect(remapKey(keys, 'KeyQ', 'MouseLeft')).toEqual(keys)
    expect(remapKey(keys, 'nope', 'KeyP')).toEqual(keys)
    expect(remapKey(keys, 'KeyQ', 'a b')).toEqual(keys)
    expect(isKeyboardCode('Chat')).toBe(false)
  })

  it('adds a key at the end of the shortest row, never twice, within the cap', () => {
    const next = addKey(keys, 'KeyP')
    const added = next.find((k) => k.code === 'KeyP')!
    expect(added).toBeDefined()
    const rowEnd = Math.max(...keys.filter((k) => k.y === added.y).map((k) => k.x + k.w))
    expect(added.x).toBeGreaterThanOrEqual(rowEnd)
    expect(added.y).not.toBe(4)
    expect(addKey(next, 'KeyP')).toEqual(next)
    let many = keys
    for (let i = 0; i < 60; i++) many = addKey(many, `F${(i % 24) + 1}`)
    expect(many.length).toBeLessThanOrEqual(MAX_KEYS)
  })

  it('removes a key, and reset brings the preset back', () => {
    const next = removeKey(keys, 'KeyB')
    expect(next.some((k) => k.code === 'KeyB')).toBe(false)
    const prefs = normalizeOverlayPrefs({ ...DEFAULT_OVERLAY_PREFS, keys: next })
    expect(keysOf(prefs).length).toBe(keys.length - 1)
    expect(keysOf({ ...prefs, keys: null })).toEqual(keys)
  })
})

describe('prefs', () => {
  it('clamps and filters stored values', () => {
    const p = normalizeOverlayPrefs(JSON.stringify({
      opacity: 9, scale: 0.1, corner: 'mid', layout: 'dvorak', mouse: 'yes',
      keys: [{ id: 'KeyQ', code: 'KeyQ', x: 1, y: 1, w: 1 }, { id: 'KeyQ2', code: 'KeyQ', x: 2, y: 1, w: 1 }, { id: 'x', code: 'MouseLeft', x: 0, y: 0, w: 1 }, { id: 'bad', code: 'KeyP', x: 'a', y: 0, w: 1 }],
    }))
    expect(p.opacity).toBe(1)
    expect(p.scale).toBe(0.6)
    expect(p.corner).toBe('bl')
    expect(p.layout).toBeNull()
    expect(p.mouse).toBe(true)
    expect(p.keys?.map((k) => k.code)).toEqual(['KeyQ'])
    expect(normalizeOverlayPrefs('garbage')).toEqual(DEFAULT_OVERLAY_PREFS)
  })

  it('snaps a drag to the nearest corner', () => {
    expect(nearestCorner(0.1, 0.9)).toBe('bl')
    expect(nearestCorner(0.9, 0.1)).toBe('tr')
    expect(nearestCorner(0.6, 0.6)).toBe('br')
    expect(nearestCorner(0.2, 0.2)).toBe('tl')
  })
})
