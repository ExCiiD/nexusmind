// CORS for POST /v1/series (audit beta.3, 11/12). The web app (app.asc3nd.app) creates the room from the browser: « Lancer
// la draft » on the web and the holder's first visit of an event's link (openAutoRoom / createRoomIfMissing). That call
// carries an Authorization header, so the browser sends a preflight first; without these headers it is refused.
// Only the app's own origin is allowed (local dev pages too, in the local test mode only). No credentials: the JWT
// travels in the header, never in a cookie. The WebSocket and the game-ended webhook need no CORS.

export const APP_ORIGIN = 'https://app.asc3nd.app'
const LOCAL_DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/

/** The origin to echo back, or null when this origin may not call the worker from a browser. */
export function allowedOrigin(origin: string | null, authMode: string | undefined): string | null {
  if (!origin) return null
  if (origin === APP_ORIGIN) return origin
  if (authMode === 'test' && LOCAL_DEV_ORIGIN.test(origin)) return origin
  return null
}

export function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '600',
    vary: 'Origin',
  }
}

/** The answer to a preflight of /v1/series: 204 with the headers for an allowed origin, 403 otherwise. */
export function preflight(origin: string | null, authMode: string | undefined): Response {
  const ok = allowedOrigin(origin, authMode)
  return ok ? new Response(null, { status: 204, headers: corsHeaders(ok) }) : new Response(null, { status: 403, headers: { vary: 'Origin' } })
}

/** The same response with the CORS headers added when the origin is allowed. */
export function withCors(res: Response, origin: string | null, authMode: string | undefined): Response {
  const ok = allowedOrigin(origin, authMode)
  if (!ok) return res
  const out = new Response(res.body, res)
  for (const [k, v] of Object.entries(corsHeaders(ok))) out.headers.set(k, v)
  return out
}
