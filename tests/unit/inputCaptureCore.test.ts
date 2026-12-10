import { describe, expect, it } from 'vitest'
import { domCodeOf, foregroundWatchScript, isGameProcess, mouseCodeOf, parseForegroundLine, wheelCodeOf } from '../../electron/main/inputCaptureCore'

describe('input capture: code mapping', () => {
  it('maps libuiohook key codes to KeyboardEvent.code', () => {
    expect(domCodeOf(0x0010)).toBe('KeyQ')
    expect(domCodeOf(0x001e)).toBe('KeyA')
    expect(domCodeOf(0x0002)).toBe('Digit1')
    expect(domCodeOf(0x001c)).toBe('Enter')
    expect(domCodeOf(0x0e1c)).toBe('NumpadEnter')
    expect(domCodeOf(0x0001)).toBe('Escape')
    expect(domCodeOf(0x0039)).toBe('Space')
    expect(domCodeOf(0xe048)).toBe('ArrowUp')
    expect(domCodeOf(0x0e48)).toBe('ArrowUp')
    expect(domCodeOf(0x9999)).toBeNull()
  })

  it('maps mouse buttons and vertical wheel notches only', () => {
    expect(mouseCodeOf(1)).toBe('MouseLeft')
    expect(mouseCodeOf(2)).toBe('MouseRight')
    expect(mouseCodeOf(3)).toBe('MouseMiddle')
    expect(mouseCodeOf(7)).toBeNull()
    expect(wheelCodeOf(1, 3)).toBe('WheelDown')
    expect(wheelCodeOf(-1, 3)).toBe('WheelUp')
    expect(wheelCodeOf(1, 4)).toBeNull()
    expect(wheelCodeOf(0, 3)).toBeNull()
  })

  it('recognises League\'s game process, not the client', () => {
    expect(isGameProcess('League of Legends')).toBe(true)
    expect(isGameProcess('LeagueClientUx')).toBe(false)
    expect(isGameProcess('Discord')).toBe(false)
    expect(isGameProcess('')).toBe(false)
  })

  it('reads the foreground watcher output', () => {
    expect(parseForegroundLine('fg:League of Legends\r')).toBe('League of Legends')
    expect(parseForegroundLine('fg:')).toBe('')
    expect(parseForegroundLine('garbage')).toBeNull()
  })

  it('the watcher only reads (no hook, no write) and exits with the app', () => {
    const s = foregroundWatchScript(4242)
    expect(s).toContain('GetForegroundWindow')
    expect(s).toContain('Get-Process -Id 4242')
    expect(s).not.toMatch(/SetWindowsHook|SendInput|keybd_event|Out-File|Set-Content|Invoke-WebRequest/i)
    expect(s.endsWith('\n\n')).toBe(true)
  })
})
