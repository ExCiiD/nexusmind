import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  defaultDisplay, elapsedLabel, launchMessageKey, recordedMs, replacesRecording, replayChipOf, reviewChoice,
  type SessionRoflView, type TeamRoflLaunchCode,
} from '../../src/lib/teamRofl'

const now = Date.parse('2026-12-10T20:00:00Z')
const rofl = (id: string, state: SessionRoflView['state'], patch = '16.24'): SessionRoflView => ({ sessionGameId: id, patch, sizeMb: 20, state, createdAt: '' })

describe('session sheet: each game\'s replay chip', () => {
  it('shows the stored replay and its state', () => {
    expect(replayChipOf('a', [rofl('a', 'playable')], null, now)).toEqual({ kind: 'playable', patch: '16.24' })
    expect(replayChipOf('a', [rofl('a', 'old-patch', '16.23')], null, now)).toEqual({ kind: 'old-patch', patch: '16.23' })
  })
  it('waits 3 days for the responsible\'s download, then shows nothing', () => {
    expect(replayChipOf('b', [], new Date(now - 3600_000).toISOString(), now)).toEqual({ kind: 'waiting' })
    expect(replayChipOf('b', [], new Date(now - 4 * 24 * 3600_000).toISOString(), now)).toBeNull()
  })
})

describe('launch results', () => {
  it('every code has a message present in both languages', () => {
    const codes: TeamRoflLaunchCode[] = ['ok', 'pick', 'no-file-name', 'client-closed', 'in-game', 'patching', 'old-patch', 'no-replay-dir', 'canceled', 'mismatch',
      'bad-file', 'exists', 'busy', 'too-soon', 'refused', 'failed', 'no-replay', 'download-failed', 'hash', 'size', 'version']
    for (const lang of ['fr', 'en']) {
      const dict = JSON.parse(readFileSync(join(__dirname, '../../src/i18n/locales', `${lang}.json`), 'utf-8'))
      for (const c of codes) {
        const key = launchMessageKey(c).split('.')
        expect(key.reduce((o: any, k) => o?.[k], dict), `${lang} ${c}`).toEqual(expect.any(String))
      }
    }
    expect(launchMessageKey('old-patch')).toBe('teamRofl.launch.oldPatch')
    expect(launchMessageKey('hash')).toBe('teamRofl.launch.badFile')
  })
})

describe('« Enregistrer ta review ? »', () => {
  const displays = [
    { id: '1', label: 'A', width: 2560, height: 1440, primary: false },
    { id: '2', label: 'B', width: 1920, height: 1080, primary: true },
  ]
  it('offers the display chosen last time, else the primary', () => {
    expect(defaultDisplay(displays, '1')).toBe('1')
    expect(defaultDisplay(displays, 'gone')).toBe('2')
    expect(defaultDisplay([], null)).toBeNull()
  })
  it('records only when asked, on a display, in the desktop app', () => {
    // The mic only by default (the PC's sound holds a Discord call's voices); the PC's sound only when chosen.
    expect(reviewChoice(true, '2', true)).toEqual({ record: true, displayId: '2', desktopAudio: false })
    expect(reviewChoice(true, '2', true, true)).toEqual({ record: true, displayId: '2', desktopAudio: true })
    expect(reviewChoice(false, '2', true)).toEqual({ record: false })
    expect(reviewChoice(true, null, true)).toEqual({ record: false })
    expect(reviewChoice(true, '2', false)).toEqual({ record: false })
  })
  it('warns when the game already has a recorded review', () => {
    expect(replacesRecording({ recordingLocalPath: 'C:/x.mp4' })).toBe(true)
    expect(replacesRecording({ recordingLocalPath: null })).toBe(false)
    expect(replacesRecording(null)).toBe(false)
  })
  it('counts the recorded time without the pauses', () => {
    const start = now - 10 * 60_000
    expect(recordedMs(start, [{ from: now - 6 * 60_000, to: now - 4 * 60_000 }], now)).toBe(8 * 60_000)
    expect(recordedMs(start, [{ from: now - 60_000, to: null }], now)).toBe(9 * 60_000)
    expect(elapsedLabel(192_000)).toBe('03:12')
    expect(elapsedLabel(3_849_000)).toBe('1:04:09')
  })
})
