/**
 * Lot 25: the time format of this user (src/lib/clockFormat.ts). Read from the user's synced preference `clockFormat`
 * when the build has it (Back, UserPreference), else from this device (localStorage, as the web does); written to both.
 * Every screen that shows a time listens to the same value (a window event when it changes).
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUserStore } from '@/store/useUserStore'
import { clockModeOf, isClockFormat, type ClockFormat, type ClockMode } from '@/lib/clockFormat'
import { CLOCK_FORMAT_STORAGE_KEY, normalizeClockFormat } from '@/lib/clockFormatPref'

// Back's key (clockFormatPref.ts): the web stores it there too.
const KEY = CLOCK_FORMAT_STORAGE_KEY
const EVENT = 'ascend:clock-format'

/** The format picked on this device, null when never picked here. */
function readLocal(): ClockFormat | null {
  try { const v = localStorage.getItem(KEY); return isClockFormat(v) ? v : null } catch { return null }
}

export function useClockFormat(): { format: ClockFormat; mode: ClockMode; setFormat: (f: ClockFormat) => void } {
  const { i18n } = useTranslation()
  const fromUser = useUserStore((s) => (s.user as unknown as { clockFormat?: unknown } | null)?.clockFormat)
  const [local, setLocal] = useState<ClockFormat | null>(readLocal)
  useEffect(() => {
    const on = () => setLocal(readLocal())
    window.addEventListener(EVENT, on)
    window.addEventListener('storage', on)
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('storage', on) }
  }, [])
  // This device's pick first (the synced value is read at sign-in, so it lags a change made here), else the synced one.
  const format: ClockFormat = local ?? normalizeClockFormat(fromUser)
  const setFormat = useCallback((f: ClockFormat) => {
    try { localStorage.setItem(KEY, f) } catch { /* a private window: this visit only */ }
    setLocal(f)
    window.dispatchEvent(new Event(EVENT))
    // The synced preference when the build has it (an unknown field is refused there: this device keeps it).
    const update = (window.api as unknown as { updateUser?: (p: Record<string, unknown>) => Promise<unknown> }).updateUser
    void update?.({ clockFormat: f })?.catch?.(() => undefined)
  }, [])
  return { format, mode: clockModeOf(format, i18n.language), setFormat }
}

/** Only the mode, for the screens that display times. */
export const useClockMode = (): ClockMode => useClockFormat().mode
