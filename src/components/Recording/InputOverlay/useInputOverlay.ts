import { useCallback, useEffect, useRef, useState } from 'react'
import { decodeInputTrack, type InputTrack } from '@/lib/inputTrackCore'
import { DEFAULT_OVERLAY_PREFS, detectKeyboardLayout, normalizeOverlayPrefs, type InputOverlayPrefs, type KeyboardLayout } from '@/lib/inputLayoutCore'

interface KeyboardWithMap { getLayoutMap?: () => Promise<Map<string, string>> }

/** What KeyQ prints on this system (Chromium's Keyboard Map API), or null when the browser cannot tell. */
async function systemKeyQ(): Promise<string | null> {
  try {
    const kb = (navigator as Navigator & { keyboard?: KeyboardWithMap }).keyboard
    const map = await kb?.getLayoutMap?.()
    return map?.get('KeyQ') ?? null
  } catch {
    return null
  }
}

/**
 * « Affichage des inputs » in a player: the recording's track (null when none was captured) and the overlay's
 * settings, saved per user (debounced). Desktop only: on the web the API is absent and nothing shows.
 */
export function useInputOverlay(recordingId: string | null | undefined) {
  const [track, setTrack] = useState<InputTrack | null>(null)
  const [prefs, setPrefsState] = useState<InputOverlayPrefs>(DEFAULT_OVERLAY_PREFS)
  const [systemLayout, setSystemLayout] = useState<KeyboardLayout>(() => detectKeyboardLayout(null, typeof navigator !== 'undefined' ? navigator.language : null))
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let alive = true
    setTrack(null)
    const api = typeof window !== 'undefined' ? window.api : undefined
    if (!recordingId || typeof api?.inputTrackGet !== 'function') return
    api.inputTrackGet(recordingId)
      .then((raw) => { if (alive) setTrack(raw ? decodeInputTrack(raw) : null) })
      .catch(() => { if (alive) setTrack(null) })
    return () => { alive = false }
  }, [recordingId])

  useEffect(() => {
    let alive = true
    const api = typeof window !== 'undefined' ? window.api : undefined
    if (typeof api?.inputOverlayGet === 'function') {
      api.inputOverlayGet().then((p) => { if (alive) setPrefsState(normalizeOverlayPrefs(p)) }).catch(() => {})
    }
    void systemKeyQ().then((q) => { if (alive) setSystemLayout(detectKeyboardLayout(q, navigator.language)) })
    return () => { alive = false }
  }, [])

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current) }, [])

  const setPrefs = useCallback((patch: Partial<InputOverlayPrefs>) => {
    setPrefsState((prev) => {
      const next = normalizeOverlayPrefs({ ...prev, ...patch })
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        const api = window.api
        if (typeof api?.inputOverlaySet === 'function') void api.inputOverlaySet(next).catch(() => {})
      }, 400)
      return next
    })
  }, [])

  return { track, prefs, setPrefs, layout: prefs.layout ?? systemLayout, systemLayout }
}
