/**
 * The in-app YouTube player page (10/12/2026, audit v2: BLOQUANT « Error 153 »). The packaged app loads its renderer
 * from file://: YouTube refuses an embed whose page has no http(s) referrer (« Video player configuration error,
 * Error 153 »), so every embedded player (external review, Review VOD, session POVs, coach view, Codex, recordings)
 * failed in the installed app while working in dev (http://localhost).
 *
 * The renderer frames this page instead (src/lib/youtubeEmbed.ts appEmbedUrl): served by the main process at ONE
 * address, http://ascend-player.localhost/embed/yt (a .localhost host: loopback by definition, nobody else can own it,
 * and a secure context). It embeds youtube-nocookie itself, so YouTube sees this page as the referrer, and relays the
 * IFrame API's postMessage both ways:
 *  - parent → YouTube: only from window.parent, origin file:// (the packaged renderer), a JSON string of 4 KB at most,
 *    and only « listening » or the commands seekTo / pauseVideo / playVideo;
 *  - YouTube → parent: only from the YouTube frame, origin youtube-nocookie. The parent (file://) cannot be named as a
 *    target origin, so it is posted to « * »: it carries the player's state (time, play state), nothing of the user's;
 *    the renderer reads it only from this frame's window and this page's origin (useYouTubePlayer).
 * The video id is checked again here (11 characters), the other parameters are whitelisted numbers / flags.
 *
 * Interception: only when the renderer is the packaged file:// one (dev already runs on http://localhost). The http
 * scheme handler answers this one host; every other http request passes through untouched (net.fetch, custom handlers
 * bypassed). https, the renderer's real traffic, is never intercepted.
 */
import { createHash } from 'node:crypto'
import { net, protocol } from 'electron'

export const YT_RELAY_HOST = 'ascend-player.localhost'
export const YT_RELAY_PATH = '/embed/yt'

const SCRIPT = `(() => {
  const YT = 'https://www.youtube-nocookie.com'
  const q = new URLSearchParams(location.search)
  const v = q.get('v') || ''
  if (!/^[A-Za-z0-9_-]{11}$/.test(v)) return
  const num = (k) => { const n = Number(q.get(k)); return Number.isInteger(n) && n > 0 && n <= 86400 ? n : 0 }
  const p = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' })
  const start = num('start'), end = num('end')
  if (start) p.set('start', String(start))
  if (end) p.set('end', String(end))
  if (q.get('autoplay') === '1') p.set('autoplay', '1')
  if (q.get('mute') === '1') p.set('mute', '1')
  const api = q.get('api') === '1'
  if (api) { p.set('enablejsapi', '1'); p.set('origin', location.origin) }
  const f = document.createElement('iframe')
  f.src = YT + '/embed/' + v + '?' + p.toString()
  f.title = 'YouTube'
  f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
  f.allowFullscreen = true
  f.referrerPolicy = 'strict-origin-when-cross-origin'
  document.body.appendChild(f)
  if (!api || parent === window) return
  const COMMANDS = ['seekTo', 'pauseVideo', 'playVideo']
  addEventListener('message', (ev) => {
    if (typeof ev.data !== 'string' || ev.data.length > 4096) return
    if (ev.source === parent && (ev.origin === 'file://' || ev.origin === 'null')) {
      let m = null
      try { m = JSON.parse(ev.data) } catch { return }
      if (!m || typeof m !== 'object') return
      if (m.event !== 'listening' && !(m.event === 'command' && COMMANDS.includes(m.func))) return
      if (f.contentWindow) f.contentWindow.postMessage(ev.data, YT)
    } else if (ev.source === f.contentWindow && ev.origin === YT) {
      parent.postMessage(ev.data, '*')
    }
  })
})()`

const HTML = `<!doctype html><html><head><meta charset="utf-8"><title>YouTube</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style></head><body><script>${SCRIPT}</script></body></html>`

const SCRIPT_HASH = createHash('sha256').update(SCRIPT).digest('base64')
const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': `default-src 'none'; script-src 'sha256-${SCRIPT_HASH}'; style-src 'unsafe-inline'; frame-src https://www.youtube-nocookie.com; base-uri 'none'; form-action 'none'`,
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

/** The page's answer for a request, or null when the request is not for it (exported for the tests). */
export function relayResponse(url: string, method: string): { status: number; body: string; headers: Record<string, string> } | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'http:' || u.hostname !== YT_RELAY_HOST) return null
  if (method !== 'GET' || u.pathname !== YT_RELAY_PATH || u.port !== '') return { status: 404, body: '', headers: { 'cache-control': 'no-store' } }
  return { status: 200, body: HTML, headers: HEADERS }
}

/** Installs the page (packaged renderer only). Call once the app is ready. */
export function registerYoutubeRelay(): void {
  if (process.env['ELECTRON_RENDERER_URL']) return
  protocol.handle('http', (request) => {
    const r = relayResponse(request.url, request.method)
    if (r) return new Response(r.body, { status: r.status, headers: r.headers })
    // Cyber YR1 (10/12): a request with a streamed body needs duplex 'half' to be passed on.
    return net.fetch(request, { bypassCustomProtocolHandlers: true, ...(request.body ? { duplex: 'half' } : {}) } as RequestInit & { bypassCustomProtocolHandlers: boolean })
  })
}
