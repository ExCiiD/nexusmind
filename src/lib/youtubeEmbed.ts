/**
 * 07/12 (user: « c'est terriblement chiant de mettre les timers à la main »): YouTube links and video clocks for the
 * VOD review. Pure functions (tests/unit/youtubeEmbed.test.ts).
 */

/** The privacy-enhanced embed host the player is loaded from (allowed by the desktop and web CSP frame-src). */
export const YT_EMBED_ORIGIN = 'https://www.youtube-nocookie.com'

const ID = /^[A-Za-z0-9_-]{6,20}$/

/** « 90 », « 90s », « 1m30s », « 1h2m3s » → seconds; null when it is none of these. */
export function parseYouTubeStart(raw: string | null | undefined): number | null {
  if (!raw) return null
  const s = raw.trim().toLowerCase()
  if (/^\d+s?$/.test(s)) return Number.parseInt(s, 10)
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!m || (!m[1] && !m[2] && !m[3])) return null
  return (Number(m[1] ?? 0) * 3600) + (Number(m[2] ?? 0) * 60) + Number(m[3] ?? 0)
}

/**
 * A YouTube link → its video id and start second. Accepts watch?v=, youtu.be/, shorts/, live/ and embed/ links (with or
 * without www./m./music.), and a start in `t=` or `start=` (query or #fragment). null for anything else.
 */
export function parseYouTubeUrl(url: string | null | undefined): { id: string; start: number | null } | null {
  if (!url) return null
  let u: URL
  try { u = new URL(url.trim()) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let id: string | null = null
  if (host === 'youtu.be') id = u.pathname.split('/')[1] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts[0] === 'watch') id = u.searchParams.get('v')
    else if (['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? '')) id = parts[1] ?? null
  }
  if (!id || !ID.test(id)) return null
  const hash = new URLSearchParams(u.hash.replace(/^#/, ''))
  const start = parseYouTubeStart(u.searchParams.get('t') ?? u.searchParams.get('start') ?? hash.get('t'))
  return { id, start }
}

/** The embed address: no cookies, the JS API on (driven by postMessage, no script loaded), our origin declared. */
export function youTubeEmbedSrc(id: string, start: number | null, origin: string): string {
  const p = new URLSearchParams({ enablejsapi: '1', rel: '0', modestbranding: '1', playsinline: '1' })
  if (start && start > 0) p.set('start', String(Math.floor(start)))
  if (origin && /^https?:\/\//.test(origin)) p.set('origin', origin)
  // Under the packaged app's file:// origin, the in-app player page instead (appEmbedUrl, below).
  return appEmbedUrl(`${YT_EMBED_ORIGIN}/embed/${encodeURIComponent(id)}?${p.toString()}`, origin)
}

/*
 * 10/12 (audit v2 BLOQUANT « Error 153 »): YouTube refuses an embed framed by a page without an http(s) referrer, which
 * is the packaged app's file:// renderer. There, every YouTube iframe frames the in-app player page instead
 * (electron/main/youtubeRelay.ts): it embeds YouTube itself and relays the IFrame API's messages.
 */
export const YT_RELAY_ORIGIN = 'http://ascend-player.localhost'
const YT_RELAY_PAGE = `${YT_RELAY_ORIGIN}/embed/yt`
const YT_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'youtube-nocookie.com'])
const currentOrigin = (): string | null => (typeof window === 'undefined' ? null : window.location.origin)

/** The renderer runs from a file:// page (the packaged app): Chromium reports its origin as « file:// » (or « null »). */
export function runsFromFile(origin: string | null | undefined = currentOrigin()): boolean {
  return origin === 'file://' || origin === 'null'
}

/**
 * A YouTube embed address as the app frames it: unchanged on the web and in dev; under file://, the in-app player page
 * with the same video (the 11-character id only) and the whitelisted parameters (start, end, autoplay, mute, and the
 * JS API when enablejsapi=1). Anything that is not a YouTube embed of an 11-character id is returned unchanged.
 */
export function appEmbedUrl(embed: string, origin: string | null | undefined = currentOrigin()): string {
  if (!runsFromFile(origin)) return embed
  let u: URL
  try { u = new URL(embed) } catch { return embed }
  const m = /^\/embed\/([A-Za-z0-9_-]{11})$/.exec(u.pathname)
  if (u.protocol !== 'https:' || !YT_HOSTS.has(u.hostname) || !m) return embed
  const p = new URLSearchParams({ v: m[1] })
  for (const k of ['start', 'end']) {
    const n = Number(u.searchParams.get(k))
    if (Number.isInteger(n) && n > 0 && n <= 86400) p.set(k, String(n))
  }
  if (u.searchParams.get('autoplay') === '1') p.set('autoplay', '1')
  if (u.searchParams.get('mute') === '1') p.set('mute', '1')
  if (u.searchParams.get('enablejsapi') === '1') p.set('api', '1')
  return `${YT_RELAY_PAGE}?${p.toString()}`
}

/** The origin the player's messages come from and go to: the in-app player page's, or YouTube's. */
export function playerOriginOf(src: string | null | undefined): string {
  return src && src.startsWith(`${YT_RELAY_ORIGIN}/`) ? YT_RELAY_ORIGIN : YT_EMBED_ORIGIN
}

/** Seconds → « 5:12 » or « 1:05:12 ». */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

/** « m:ss » or « h:mm:ss » (spaces ignored) → seconds; null when it is not a valid clock. */
export function parseClock(text: string): number | null {
  const s = text.replace(/\s+/g, '')
  let m = s.match(/^(\d{1,3}):([0-5]\d)$/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  m = s.match(/^(\d{1,2}):([0-5]\d):([0-5]\d)$/)
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
  return null
}

/**
 * A message from the embedded player, parsed, or null. Only trust it once the caller has checked `event.origin` and
 * `event.source` (the iframe's window). Shapes: infoDelivery {info: {currentTime?, playerState?, duration?}},
 * onStateChange {info: number}, onReady.
 */
export function readPlayerMessage(data: unknown): { currentTime?: number; state?: number; duration?: number; ready?: boolean } | null {
  let msg: unknown = data
  if (typeof data === 'string') { try { msg = JSON.parse(data) } catch { return null } }
  if (!msg || typeof msg !== 'object') return null
  const { event, info } = msg as { event?: unknown; info?: unknown }
  if (event === 'onReady') return { ready: true }
  if (event === 'onStateChange' && typeof info === 'number') return { state: info }
  if (event === 'infoDelivery' && info && typeof info === 'object') {
    const i = info as Record<string, unknown>
    const out: { currentTime?: number; state?: number; duration?: number } = {}
    if (typeof i.currentTime === 'number' && Number.isFinite(i.currentTime)) out.currentTime = i.currentTime
    if (typeof i.playerState === 'number') out.state = i.playerState
    if (typeof i.duration === 'number' && Number.isFinite(i.duration)) out.duration = i.duration
    return out
  }
  return null
}
