import { useEffect, type RefObject } from 'react'
import { WatchAccumulator, type ReviewLevel } from '@/lib/reviewStatusCore'
import { invalidateCached } from '@/lib/queryCache'

/**
 * « Review partielle » (DECISIONS 29/11/2026): counts the real playback of the game's video inside `containerRef`
 * (a paused video, a seek or a rewind add nothing) and sends it to the main process by batches: every ~10 s of
 * playback, on pause, when the window is hidden, and when the player closes. 60 s cumulated make the game partially
 * reviewed (src/lib/reviewStatusCore.ts). Media events don't bubble: listened in the capture phase on the document,
 * so a player mounted after the container still counts. Desktop only: the API is optional.
 */
export function useReviewWatchTime(containerRef: RefObject<HTMLElement>, gameId: string | null | undefined) {
  useEffect(() => {
    const send = window.api?.reviewAddWatchTime
    if (!gameId || !send) return
    const acc = new WatchAccumulator()
    let level: ReviewLevel | null = null
    const flush = () => {
      const sec = acc.take()
      if (sec <= 0) return
      send(gameId, Math.round(sec * 10) / 10)
        .then((p) => {
          // The lists read the status again only when the game changed level (out of « en attente »).
          if (level !== null && p.reviewLevel !== level) invalidateCached('games:')
          level = p.reviewLevel
        })
        .catch(() => acc.restore(sec))
    }
    const videoOf = (e: Event): HTMLVideoElement | null =>
      e.target instanceof HTMLVideoElement && containerRef.current?.contains(e.target) ? e.target : null
    const onTime = (e: Event) => {
      const v = videoOf(e)
      if (!v) return
      acc.onTime(v.currentTime, v.paused)
      if (acc.due()) flush()
    }
    const onSeeked = (e: Event) => { const v = videoOf(e); if (v) acc.reset(v.currentTime) }
    const onPause = (e: Event) => { if (videoOf(e)) { acc.reset(null); flush() } }
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('timeupdate', onTime, true)
    document.addEventListener('seeked', onSeeked, true)
    document.addEventListener('pause', onPause, true)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    // The first answer tells the level the game had: a later change refreshes the lists.
    void window.api.reviewProgress?.([gameId]).then((r) => { if (level === null) level = r[gameId]?.reviewLevel ?? 'none' }).catch(() => {})
    return () => {
      document.removeEventListener('timeupdate', onTime, true)
      document.removeEventListener('seeked', onSeeked, true)
      document.removeEventListener('pause', onPause, true)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [containerRef, gameId])
}
