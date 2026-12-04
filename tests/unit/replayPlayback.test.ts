import { describe, it, expect } from 'vitest'
import { clearReplayPlaybackOnPhase, errorCode, isReplayPlayback, REAL_GAME_PHASES, setReplayPlayback } from '../../electron/main/replayPlayback'

describe('the replay mark (Cyber R1, 05/12)', () => {
  it('a real game phase clears it, so the game is detected and recorded', () => {
    for (const phase of REAL_GAME_PHASES) {
      setReplayPlayback(true)
      expect(isReplayPlayback()).toBe(true)
      expect(clearReplayPlaybackOnPhase(phase)).toBe(true)
      expect(isReplayPlayback()).toBe(false)
    }
  })

  it('the phases of a replay, of the lobby or of a queue keep it', () => {
    for (const phase of ['WatchInProgress', 'Lobby', 'None', 'Matchmaking', 'ReadyCheck', null, undefined]) {
      setReplayPlayback(true)
      expect(clearReplayPlaybackOnPhase(phase)).toBe(false)
      expect(isReplayPlayback()).toBe(true)
    }
    setReplayPlayback(false)
  })

  it('it still goes by itself after 4 h', () => {
    setReplayPlayback(true, 0)
    expect(isReplayPlayback(4 * 3_600_000 - 1)).toBe(true)
    expect(isReplayPlayback(4 * 3_600_000 + 1)).toBe(false)
  })
})

describe('errors in the replay log (Cyber R3, 05/12)', () => {
  it('only a code or a name, never the message (a full path holds the Windows user name)', () => {
    const fsError = Object.assign(new Error("ENOENT: no such file or directory, open 'C:\\Users\\someone\\Documents\\x.rofl'"), { code: 'ENOENT' })
    expect(errorCode(fsError)).toBe('ENOENT')
    expect(errorCode(new TypeError('C:\\Users\\someone\\secret'))).toBe('TypeError')
    expect(errorCode('C:\\Users\\someone')).toBe('error')
    expect(errorCode({ code: 'C:\\Users\\x' })).toBe('error')
    expect(errorCode(null)).toBe('error')
  })
})
