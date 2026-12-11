/**
 * Tournois v2 phase 2 (05/12/2026, docs/notes/IMPORT_BRACKET_05-12.md): the external-bracket import's read-only proxy.
 * The app never holds the Toornament key: it calls /bracket/... with its Supabase token, this route checks it, applies
 * a per-account limit, and forwards an allow-listed GET (no query string) to the source, the key added here.
 *
 *   GET /bracket/leamateur/tournaments
 *   GET /bracket/leamateur/calendar/byTournament/{id}
 *   GET /bracket/leamateur/playoffs/{id}
 *   GET /bracket/leamateur/team/{id}
 *   GET /bracket/toornament/tournaments/{id}[/participants|/stages|/groups|/rounds|/matches]
 *
 * Only `content-type` and `content-range` come back; answers above 2 MB or slower than 10 s are refused.
 */
import { CORS_HEADERS } from './handler'
import { betaAllowed, BETA_REQUIRED_ERROR, type BetaGateEnv } from './betaGate'

export interface BracketEnv extends BetaGateEnv {
  /** Secret: the Toornament viewer API key (developer.toornament.com). Without it, Toornament answers 503. */
  TOORNAMENT_API_KEY?: string
  /** 60 calls / min per account (wrangler.toml), apart from the Riot budget. */
  BRACKET_LIMITER?: { limit: (opts: { key: string }) => Promise<{ success: boolean }> }
}

export interface BracketDeps {
  verifyUser: (req: Request) => Promise<{ sub?: string; is_anonymous?: boolean; beta?: unknown } | null>
  fetchUpstream: (url: string, init: RequestInit) => Promise<Response>
}

export const BRACKET_PREFIX = '/bracket/'
export const MAX_BRACKET_BYTES = 2 * 1024 * 1024
const TIMEOUT_MS = 10_000
const ID = '\\d{1,20}'

const LEAMATEUR: RegExp[] = [
  /^\/tournaments$/,
  new RegExp(`^/calendar/byTournament/${ID}$`),
  new RegExp(`^/playoffs/${ID}$`),
  new RegExp(`^/team/${ID}$`),
]
const TOORNAMENT = new RegExp(`^/tournaments/${ID}(/(participants|stages|groups|rounds|matches))?$`)
/** The Range a list may carry: its own unit, at most 128 items. */
const RANGE = /^(participants|groups|rounds|matches)=(\d{1,5})-(\d{1,5})$/

export type BracketRoute =
  | { ok: true; provider: 'leamateur' | 'toornament'; upstream: string; range: string | null }
  | { ok: false; status: number; error: string }

/** Maps /bracket/... to the source's URL, or explains the refusal. Pure. */
export function routeBracket(method: string, url: URL, rangeHeader: string | null): BracketRoute {
  if (method !== 'GET') return { ok: false, status: 405, error: 'method_not_allowed' }
  if (url.search !== '') return { ok: false, status: 400, error: 'query_not_allowed' }
  const m = /^\/bracket\/(leamateur|toornament)(\/.*)$/.exec(url.pathname)
  if (!m || m[2].includes('..') || m[2].includes('//')) return { ok: false, status: 404, error: 'unknown_route' }
  const [, provider, path] = m
  if (provider === 'leamateur') {
    if (!LEAMATEUR.some((re) => re.test(path))) return { ok: false, status: 403, error: 'endpoint_not_allowed' }
    return { ok: true, provider, upstream: `https://api.leamateur.pro${path}`, range: null }
  }
  const t = TOORNAMENT.exec(path)
  if (!t) return { ok: false, status: 403, error: 'endpoint_not_allowed' }
  let range: string | null = null
  if (rangeHeader) {
    const r = RANGE.exec(rangeHeader.trim())
    const list = t[2]
    if (!r || !list || r[1] !== list || Number(r[3]) < Number(r[2]) || Number(r[3]) - Number(r[2]) >= 128) {
      return { ok: false, status: 400, error: 'range_not_allowed' }
    }
    range = `${r[1]}=${r[2]}-${r[3]}`
  }
  return { ok: true, provider: 'toornament', upstream: `https://api.toornament.com/viewer/v2${path}`, range }
}

const json = (status: number, body: Record<string, unknown>, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS_HEADERS, ...extra } })

/** Reads at most `max` bytes of a body; null when it is longer. */
async function readCapped(res: Response, max: number): Promise<ArrayBuffer | null> {
  const declared = Number(res.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > max) return null
  if (!res.body) return new ArrayBuffer(0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.byteLength }
  return out.buffer
}

export async function handleBracket(req: Request, env: BracketEnv, deps: BracketDeps): Promise<Response> {
  const route = routeBracket(req.method, new URL(req.url), req.headers.get('range'))
  if (!route.ok) return json(route.status, { error: route.error })

  const user = await deps.verifyUser(req)
  if (!user?.sub || user.is_anonymous) return json(401, { error: 'login_required' })
  // 12/12: the closed beta (betaGate.ts), once REQUIRE_BETA_CLAIM is on.
  if (!betaAllowed(user, env)) return json(403, { error: BETA_REQUIRED_ERROR })
  if (env.BRACKET_LIMITER) {
    const { success } = await env.BRACKET_LIMITER.limit({ key: user.sub })
    if (!success) return json(429, { error: 'user_rate_limited' }, { 'retry-after': '20', 'x-rate-limit-type': 'proxy-bracket' })
  }

  const headers: Record<string, string> = { accept: 'application/json' }
  if (route.provider === 'toornament') {
    if (!env.TOORNAMENT_API_KEY) return json(503, { error: 'not_configured' })
    headers['x-api-key'] = env.TOORNAMENT_API_KEY
    if (route.range) headers.range = route.range
  }
  let upstream: Response
  try {
    upstream = await deps.fetchUpstream(route.upstream, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch {
    return json(504, { error: 'upstream_unreachable' })
  }
  if (upstream.status === 404) return json(404, { error: 'not_found' })
  if (upstream.status === 401 || upstream.status === 403) return json(502, { error: 'upstream_refused' })
  if (upstream.status === 429) return json(429, { error: 'upstream_rate_limited' }, { 'retry-after': upstream.headers.get('retry-after') ?? '60' })
  if (upstream.status === 416) return json(416, { error: 'range_out_of_bounds' })
  if (upstream.status !== 200 && upstream.status !== 206) return json(502, { error: 'upstream_error', status: upstream.status })
  if (!/^application\/json\b/i.test(upstream.headers.get('content-type') ?? '')) return json(502, { error: 'upstream_not_json' })
  // Cyber TV4: the timeout (or an abort) can also fire while the body is read: a 504 with the CORS headers, never a bare 500.
  let body: ArrayBuffer | null
  try { body = await readCapped(upstream, MAX_BRACKET_BYTES) } catch { return json(504, { error: 'upstream_unreachable' }) }
  if (body === null) return json(502, { error: 'upstream_too_large' })
  const out: Record<string, string> = { ...CORS_HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }
  const cr = upstream.headers.get('content-range')
  if (cr && /^(participants|groups|rounds|matches) \d+-\d+\/\d+$/.test(cr)) out['content-range'] = cr
  return new Response(body, { status: upstream.status, headers: out })
}
