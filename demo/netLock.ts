/**
 * Site demo: no request leaves the page (docs/contracts/site-demo.md § 4). The champion icons come from Data Dragon
 * but are hosted under /demo/ddragon/ (user's choice 30/11, Cyber's GDPR condition: the visitor's IP never reaches
 * Riot): an icon URL of the hosted list is rewritten to its local copy, any other off-origin image gets an empty
 * image. The CSP of /demo/* enforces the same thing (connect-src 'none', img-src 'self' data: blob:). This lock
 * makes it deterministic (a refused call fails at once, like the app offline) and keeps the dev server honest.
 */
import hosted from './ddragon-assets.json'

/** Data Dragon version pinned for the demo: the current season's, checked on 30/11/2026 (versions.json). */
export const DDRAGON_VERSION = '16.23.1'
const DDRAGON = 'https://ddragon.leagueoflegends.com'
const CDN = `${DDRAGON}/cdn/`
const HOSTED = new Set<string>(hosted)

/** The local copy of a hosted Data Dragon image (demo/fetch-ddragon.mjs), or null. */
const localCopy = (url: string) => (HOSTED.has(url) ? `${import.meta.env.BASE_URL}ddragon/${url.slice(CDN.length)}` : null)

// No fetch at all, not even to this site (/api/access stays out of reach). The app's only version lookup
// (src/lib/ddragon.ts, versions.json) is answered here with the pinned version, without a request.
window.fetch = (input: RequestInfo | URL) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url === `${DDRAGON}/api/versions.json`) return Promise.resolve(new Response(JSON.stringify([DDRAGON_VERSION]), { headers: { 'Content-Type': 'application/json' } }))
  return Promise.reject(new TypeError('Démo : pas de réseau'))
}
try { localStorage.setItem('ascend:ddragon-version', DDRAGON_VERSION) } catch { /* storage blocked: the answer above still pins it */ }

class NoSocket { constructor() { throw new Error('Démo : pas de réseau') } }
;(window as any).WebSocket = NoSocket
;(window as any).EventSource = NoSocket
;(window as any).XMLHttpRequest = NoSocket
navigator.sendBeacon = () => false

// Images: same origin and data:/blob: pass; a hosted Data Dragon icon goes to its local copy; every other host
// (other Riot images, rank emblems, profile icons, Supabase Storage, the cut-out host, YouTube thumbnails) gets an
// empty image and the screen shows its fallback.
// A Data Dragon image asked for but not hosted is noted (no request): `COLLECT=1 node demo/shots.mjs` reads
// window.__ddragonMissing to extend demo/ddragon-assets.json, then demo/fetch-ddragon.mjs downloads the new ones.
const missing: Set<string> = ((window as any).__ddragonMissing = new Set<string>())
const imageUrl = (v: string) => {
  if (!/^https?:/i.test(v) || v.startsWith(location.origin + '/')) return v
  const local = localCopy(v)
  if (!local && v.startsWith(CDN) && /\.(png|jpe?g|webp)$/i.test(v)) missing.add(v)
  return local ?? 'data:,'
}
const imgSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!
Object.defineProperty(HTMLImageElement.prototype, 'src', {
  ...imgSrc,
  set(v: string) { imgSrc.set!.call(this, typeof v === 'string' ? imageUrl(v) : v) },
})
const setAttr = Element.prototype.setAttribute
Element.prototype.setAttribute = function (name: string, value: string) {
  if ((name === 'src' || name === 'href') && (this instanceof HTMLImageElement || this instanceof SVGImageElement || this instanceof HTMLIFrameElement)) value = imageUrl(String(value))
  return setAttr.call(this, name, value)
}
