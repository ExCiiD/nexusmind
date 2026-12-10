/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · pure pieces of the capture (inputCapture.ts).
 *
 * uiohook-napi reports keys as libuiohook virtual codes (PC set-1 scan codes, 0x0E… / 0xE0… for the extended keys);
 * the track stores KeyboardEvent.code names, the ones the player's edit mode reads when a key is pressed there.
 */

const BASE: Record<number, string> = {
  0x0001: 'Escape',
  0x0002: 'Digit1', 0x0003: 'Digit2', 0x0004: 'Digit3', 0x0005: 'Digit4', 0x0006: 'Digit5',
  0x0007: 'Digit6', 0x0008: 'Digit7', 0x0009: 'Digit8', 0x000a: 'Digit9', 0x000b: 'Digit0',
  0x000c: 'Minus', 0x000d: 'Equal', 0x000e: 'Backspace', 0x000f: 'Tab',
  0x0010: 'KeyQ', 0x0011: 'KeyW', 0x0012: 'KeyE', 0x0013: 'KeyR', 0x0014: 'KeyT', 0x0015: 'KeyY', 0x0016: 'KeyU',
  0x0017: 'KeyI', 0x0018: 'KeyO', 0x0019: 'KeyP', 0x001a: 'BracketLeft', 0x001b: 'BracketRight', 0x001c: 'Enter',
  0x001d: 'ControlLeft',
  0x001e: 'KeyA', 0x001f: 'KeyS', 0x0020: 'KeyD', 0x0021: 'KeyF', 0x0022: 'KeyG', 0x0023: 'KeyH', 0x0024: 'KeyJ',
  0x0025: 'KeyK', 0x0026: 'KeyL', 0x0027: 'Semicolon', 0x0028: 'Quote', 0x0029: 'Backquote',
  0x002a: 'ShiftLeft', 0x002b: 'Backslash',
  0x002c: 'KeyZ', 0x002d: 'KeyX', 0x002e: 'KeyC', 0x002f: 'KeyV', 0x0030: 'KeyB', 0x0031: 'KeyN', 0x0032: 'KeyM',
  0x0033: 'Comma', 0x0034: 'Period', 0x0035: 'Slash', 0x0036: 'ShiftRight', 0x0037: 'NumpadMultiply',
  0x0038: 'AltLeft', 0x0039: 'Space', 0x003a: 'CapsLock',
  0x003b: 'F1', 0x003c: 'F2', 0x003d: 'F3', 0x003e: 'F4', 0x003f: 'F5', 0x0040: 'F6', 0x0041: 'F7', 0x0042: 'F8',
  0x0043: 'F9', 0x0044: 'F10', 0x0045: 'NumLock', 0x0046: 'ScrollLock',
  0x0047: 'Numpad7', 0x0048: 'Numpad8', 0x0049: 'Numpad9', 0x004a: 'NumpadSubtract',
  0x004b: 'Numpad4', 0x004c: 'Numpad5', 0x004d: 'Numpad6', 0x004e: 'NumpadAdd',
  0x004f: 'Numpad1', 0x0050: 'Numpad2', 0x0051: 'Numpad3', 0x0052: 'Numpad0', 0x0053: 'NumpadDecimal',
  0x0056: 'IntlBackslash', 0x0057: 'F11', 0x0058: 'F12',
  0x0e1c: 'NumpadEnter', 0x0e1d: 'ControlRight', 0x0e35: 'NumpadDivide', 0x0e38: 'AltRight',
  0x0e47: 'Home', 0x0e48: 'ArrowUp', 0x0e49: 'PageUp', 0x0e4b: 'ArrowLeft', 0x0e4d: 'ArrowRight',
  0x0e4f: 'End', 0x0e50: 'ArrowDown', 0x0e51: 'PageDown', 0x0e52: 'Insert', 0x0e53: 'Delete',
  0x0e5b: 'MetaLeft', 0x0e5c: 'MetaRight', 0x0e5d: 'ContextMenu',
  // libuiohook spells the arrows (and, on some builds, the block above them) 0xE0xx instead of 0x0Exx.
  0xe047: 'Home', 0xe048: 'ArrowUp', 0xe049: 'PageUp', 0xe04b: 'ArrowLeft', 0xe04d: 'ArrowRight',
  0xe04f: 'End', 0xe050: 'ArrowDown', 0xe051: 'PageDown', 0xe052: 'Insert', 0xe053: 'Delete',
}

/** A libuiohook key code → its KeyboardEvent.code, or null (unknown keys are not recorded). */
export function domCodeOf(keycode: number): string | null {
  return BASE[keycode] ?? null
}

/** libuiohook mouse buttons: 1 left, 2 right, 3 middle, 4 / 5 the side buttons. */
export function mouseCodeOf(button: number): string | null {
  switch (button) {
    case 1: return 'MouseLeft'
    case 2: return 'MouseRight'
    case 3: return 'MouseMiddle'
    case 4: return 'MouseX1'
    case 5: return 'MouseX2'
    default: return null
  }
}

/** libuiohook wheel: direction 3 = vertical; rotation > 0 = towards the user (down). Horizontal tilts are ignored. */
export function wheelCodeOf(rotation: number, direction: number | undefined): 'WheelUp' | 'WheelDown' | null {
  if (direction !== undefined && direction !== 3) return null
  if (rotation > 0) return 'WheelDown'
  if (rotation < 0) return 'WheelUp'
  return null
}

/** The process that owns League's in-game window (not the client « LeagueClientUx »). */
export function isGameProcess(name: string | null | undefined): boolean {
  return (name ?? '').trim().toLowerCase() === 'league of legends'
}

/**
 * The foreground watcher (hidden PowerShell, read-only): prints the name of the process that owns the window in
 * front each time it changes, and exits when Ascend is gone. Two user32 reads, no hook, nothing written anywhere.
 */
export function foregroundWatchScript(parentPid: number): string {
  const pid = Math.max(1, Math.floor(parentPid))
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    'Add-Type -Namespace AscendFg -Name W -MemberDefinition \'[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr h, out uint p);\'',
    '$last = [IntPtr]::Zero; $tick = 0',
    'while ($true) {',
    '  $h = [AscendFg.W]::GetForegroundWindow()',
    '  if ($h -ne $last) {',
    '    $last = $h; $p = 0; [void][AscendFg.W]::GetWindowThreadProcessId($h, [ref]$p); $n = \'\'',
    '    if ($p -gt 0) { $n = (Get-Process -Id $p).ProcessName }',
    '    [Console]::Out.WriteLine("fg:" + $n); [Console]::Out.Flush()',
    '  }',
    `  $tick++; if ($tick % 8 -eq 0) { if (-not (Get-Process -Id ${pid})) { exit } }`,
    // 250 ms: one GetForegroundWindow call (microseconds) per tick, a process lookup only when the window changes.
    // Longer would let keys typed right after an alt-tab into another window count as game keys.
    `  Start-Sleep -Milliseconds ${FOREGROUND_POLL_MS}`,
    '}',
    // Read from stdin (-Command -): a blank line ends the multi-line block.
    '',
    '',
  ].join('\n')
}

export const FOREGROUND_POLL_MS = 250

/** A line of the watcher's output → the foreground process name, or null for anything else. */
export function parseForegroundLine(line: string): string | null {
  const m = /^fg:(.*)$/.exec(line.trim())
  return m ? m[1].trim() : null
}
