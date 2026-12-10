import { useCallback, useEffect, useRef, useState } from 'react'
import { playerOriginOf, readPlayerMessage } from '@/lib/youtubeEmbed'

/** YouTube player states (the IFrame API's numbers). */
export const YT_PLAYING = 1
export const YT_PAUSED = 2

/**
 * 07/12: drives an embedded YouTube player without loading YouTube's IFrame API script (the CSP has `script-src
 * 'self'`): the iframe is loaded with `enablejsapi=1`, we post « listening » until it answers, read its
 * `infoDelivery` messages (current time, state) and post commands (seekTo, pauseVideo, playVideo).
 * A message is read only when its origin is the embed host AND its source is this iframe's window.
 * 10/12: in the packaged app (file://) the iframe is the in-app player page that relays YouTube (youtubeEmbed.ts
 * appEmbedUrl, electron/main/youtubeRelay.ts): its origin replaces YouTube's, read from the iframe's own address.
 * `onPause(time)` fires when the player goes to paused.
 */
export function useYouTubePlayer(onPause?: (time: number) => void) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const timeRef = useRef(0)
  const [ready, setReady] = useState(false)
  const [state, setState] = useState<number | null>(null)
  const [time, setTime] = useState(0)
  const pauseRef = useRef(onPause)
  pauseRef.current = onPause

  const post = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow
    if (!win) return
    win.postMessage(JSON.stringify({ ...payload, id: 'ascend-vod', channel: 'widget' }), playerOriginOf(iframeRef.current?.src))
  }, [])

  useEffect(() => {
    let lastShown = -1
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== playerOriginOf(iframeRef.current?.src)) return
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return
      const m = readPlayerMessage(e.data)
      if (!m) return
      if (m.ready) setReady(true)
      if (m.currentTime !== undefined) {
        setReady(true)
        timeRef.current = m.currentTime
        // The visible clock moves once a second (the player reports about 4 times a second).
        const whole = Math.floor(m.currentTime)
        if (whole !== lastShown) { lastShown = whole; setTime(whole) }
      }
      if (m.state !== undefined) {
        setState((prev) => {
          if (m.state === YT_PAUSED && prev !== YT_PAUSED) pauseRef.current?.(timeRef.current)
          return m.state!
        })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // Until the player answers, say « listening » every half second (what the IFrame API does), from its load on.
  useEffect(() => {
    if (ready) return undefined
    const id = window.setInterval(() => post({ event: 'listening' }), 500)
    return () => window.clearInterval(id)
  }, [ready, post])

  const onLoad = useCallback(() => { setReady(false); post({ event: 'listening' }) }, [post])
  const seekTo = useCallback((sec: number) => { post({ event: 'command', func: 'seekTo', args: [sec, true] }); timeRef.current = sec; setTime(Math.floor(sec)) }, [post])
  const pause = useCallback(() => post({ event: 'command', func: 'pauseVideo', args: [] }), [post])
  const play = useCallback(() => post({ event: 'command', func: 'playVideo', args: [] }), [post])
  /** The current time, precise (not the once-a-second clock). */
  const now = useCallback(() => timeRef.current, [])

  return { iframeRef, onLoad, ready, state, time, now, seekTo, pause, play }
}
