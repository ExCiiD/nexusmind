// ascend-draft worker: creation, WebSocket entry, game-ended webhook. Everything else answers 404 JSON.
import { authorizer } from './authFactory'
import type { AuthFactoryEnv } from './authFactory'
import { DraftBudget } from './budget'
import { parseSeriesOptions } from './protocol'
import { roomTokens } from './links'
import { preflight, withCors } from './cors'
import { DraftRoom } from './room'
import { constantTimeEqual, randomToken, sha256Hex } from './util'

export { DraftRoom, DraftBudget }

export interface Env extends AuthFactoryEnv {
  DRAFT_ROOM: DurableObjectNamespace<DraftRoom>
  DRAFT_BUDGET: DurableObjectNamespace<DraftBudget>
  GAME_EVENT_SECRET?: string
  MAX_SERIES_PER_DAY?: string
}

const json = (body: unknown, status = 200): Response => Response.json(body, { status })
const notFound = (): Response => json({ error: 'not_found' }, 404)
const SERIES_ROUTE = /^\/v1\/series\/([A-Za-z0-9_-]{8,32})\/(ws|game-ended)$/
const MAX_BODY = 20_000

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)

    if (url.pathname === '/v1/series') {
      const origin = req.headers.get('origin')
      if (req.method === 'OPTIONS') return preflight(origin, env.AUTH_MODE)
      if (req.method === 'POST') return withCors(await createSeries(req, env), origin, env.AUTH_MODE)
    }

    const m = SERIES_ROUTE.exec(url.pathname)
    if (!m) return notFound()
    const [, id, what] = m
    const stub = env.DRAFT_ROOM.get(env.DRAFT_ROOM.idFromName(id))

    if (what === 'ws' && req.method === 'GET') {
      if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'upgrade_required' }, 426)
      return stub.fetch(new Request('https://room/ws', req))
    }

    if (what === 'game-ended' && req.method === 'POST') {
      const secret = env.GAME_EVENT_SECRET
      const given = req.headers.get('x-draft-secret') ?? ''
      // a missing secret refuses everything; the comparison is constant time
      if (!secret || !constantTimeEqual(given, secret)) return json({ error: 'bad_secret' }, 401)
      const text = await req.text()
      if (text.length > 1000) return json({ error: 'too_large' }, 413)
      let b: Record<string, unknown>
      try {
        b = JSON.parse(text)
      } catch {
        return json({ error: 'bad_json' }, 400)
      }
      const keys = Object.keys(b)
      const okKeys = keys.every((k) => k === 'matchId' || k === 'winner' || k === 'winnerSide')
      if (!okKeys || typeof b.matchId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(b.matchId)) return json({ error: 'bad_field' }, 400)
      if (b.winner != null && b.winner !== 'A' && b.winner !== 'B') return json({ error: 'bad_field' }, 400)
      if (b.winnerSide != null && b.winnerSide !== 'blue' && b.winnerSide !== 'red') return json({ error: 'bad_field' }, 400)
      return stub.fetch(new Request('https://room/game-ended', { method: 'POST', body: JSON.stringify(b) }))
    }
    return notFound()
  },
} satisfies ExportedHandler<Env>

/**
 * POST /v1/series  { seriesId, champions, ddragonVersion }  with the creator's JWT.
 * The series already exists in Supabase (the app called create_draft_series with the same JWT: confirmed member,
 * 20 a day per group). The options come from that row, read under the caller's JWT, so nobody can open a room with
 * other options, or for a series they do not hold. The id is the one the RPC made.
 */
async function createSeries(req: Request, env: Env): Promise<Response> {
  const auth = authorizer(env)
  const bearer = /^Bearer (.{1,1800})$/.exec(req.headers.get('authorization') ?? '')
  const jwt = bearer?.[1]
  const uid = jwt ? await auth.verifyJwt(jwt) : null
  if (!jwt || !uid) return json({ error: 'forbidden' }, 401)
  const text = await req.text()
  if (text.length > MAX_BODY) return json({ error: 'too_large' }, 413)
  let body: Record<string, unknown>
  try {
    body = JSON.parse(text)
  } catch {
    return json({ error: 'bad_json' }, 400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad_message' }, 400)
  if (Object.keys(body).some((k) => k !== 'seriesId' && k !== 'champions' && k !== 'ddragonVersion')) return json({ error: 'extra_field' }, 400)
  const id = body.seriesId
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,32}$/.test(id)) return json({ error: 'bad_field', field: 'seriesId' }, 400)

  // One answer for an unknown series, a series of another group and a member who is not confirmed.
  const series = await auth.loadSeries(jwt, id)
  if (!series || series.status !== 'open' || series.holderUid !== uid) return json({ error: 'forbidden' }, 403)
  const parsed = parseSeriesOptions({ ...series.options, holderUid: series.holderUid, champions: body.champions, ddragonVersion: body.ddragonVersion })
  if (!parsed.ok) return json({ error: parsed.code, field: parsed.field }, 400)

  const room = env.DRAFT_ROOM.get(env.DRAFT_ROOM.idFromName(id))
  if ((await room.fetch(new Request('https://room/exists'))).ok) return json({ error: 'exists' }, 409)
  const budget = env.DRAFT_BUDGET.get(env.DRAFT_BUDGET.idFromName('global'))
  if (!(await budget.take())) return json({ error: 'daily_limit' }, 429)
  // A series made with its event (SPEC_DRAFTER 5.10) already has its link, shared in advance: the room takes those
  // tokens. Read after the budget (Cyber): reading them marks the series opened, which must not happen for a room the
  // budget refuses. The room is created now, at its real opening, so its 7 days of retention count from here.
  const preset = await auth.loadRoomLinks(jwt, id)
  if (preset === 'forbidden') return json({ error: 'forbidden' }, 403)
  if (preset === 'unavailable') return json({ error: 'create_failed' }, 503)

  const context = await auth.loadContext(jwt, id)
  const { adverse, spectator } = roomTokens(preset, randomToken)
  const r = await room.fetch(
    new Request('https://room/init', {
      method: 'POST',
      body: JSON.stringify({ id, options: parsed.options, context, linkHashes: { adverse: await sha256Hex(adverse), spectator: await sha256Hex(spectator) } }),
    }),
  )
  if (!r.ok) return json({ error: r.status === 409 ? 'exists' : 'create_failed' }, r.status === 409 ? 409 : 500)
  // The only time the worker returns the two tokens (the holder can regenerate them with revokeLink). For a series made
  // with its event they are the ones its group already reads in the Planning.
  return json({ id, adverseToken: adverse, spectatorToken: spectator }, 201)
}
