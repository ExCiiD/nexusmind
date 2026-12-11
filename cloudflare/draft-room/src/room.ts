// DraftRoom: one Durable Object per series. WebSocket hibernation, state persisted in SQLite after every change,
// a single alarm on the next deadline. All rules live in machine.ts; this class only does the I/O.
import { DurableObject } from 'cloudflare:workers'
import { canAdmit, chooseEviction, connectDecision, helloDeadline, helloExpired } from './admission'
import type { ConnKind, Counts, PoolSocket } from './admission'
import type { Authorizer } from './auth'
import { authorizer } from './authFactory'
import type { AuthFactoryEnv } from './authFactory'
import { resolveHello, verifyFreshMember } from './connect'
import { buildHolderRequest } from './holderSync'
import { buildRecord } from './record'
import { buildRecordRequest, recordSucceeded } from './recordSync'
import type { RecordSyncEnv } from './recordSync'
import type { HolderSyncEnv } from './holderSync'
import type { RoomContext } from './context'
import { createState, nextAlarmAt, reduce } from './machine'
import type { Actor, Effect, MachineEvent, SeriesState } from './machine'
import { parseClientMessage } from './protocol'
import type { ClientMessage, ErrorCode, SeriesOptions } from './protocol'
import { snapshotFor } from './snapshot'
import { randomToken, rateCheck, secureRand, sha256Hex } from './util'
import type { RateState } from './util'

export interface RoomEnv extends AuthFactoryEnv, HolderSyncEnv, RecordSyncEnv {
  GAME_EVENT_SECRET?: string
}

interface Attachment {
  actor: Actor | null
  rate: RateState
  connectedAt: number
  /** set before the hello is checked, cleared when it is accepted: such a socket cannot be evicted (DL1) */
  helloAt?: number
}

interface RunExtra {
  newToken?: string | null
  /** the fresh JWT of the person who becomes holder (forwarded to the Edge Function, never stored) */
  holderJwt?: string | null
}

export class DraftRoom extends DurableObject<RoomEnv> {
  private cache: SeriesState | null | undefined
  private auth: Authorizer

  constructor(ctx: DurableObjectState, env: RoomEnv) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
    this.auth = authorizer(env)
  }

  // ------------------------------------------------------------ storage

  private load(): SeriesState | null {
    if (this.cache !== undefined) return this.cache
    const row = this.ctx.storage.sql.exec("SELECT v FROM kv WHERE k = 'state'").toArray()[0] as { v: string } | undefined
    this.cache = row ? (JSON.parse(row.v) as SeriesState) : null
    return this.cache
  }

  private save(s: SeriesState): void {
    this.cache = s
    this.ctx.storage.sql.exec("INSERT INTO kv (k, v) VALUES ('state', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(s))
  }

  // ------------------------------------------------------------ HTTP (called by the worker only)

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/init' && req.method === 'POST') {
      if (this.load()) return Response.json({ error: 'exists' }, { status: 409 })
      const body = (await req.json()) as { id: string; options: SeriesOptions; context: RoomContext | null; linkHashes: { adverse: string; spectator: string } }
      const s = createState(body.id, body.options, body.linkHashes, Date.now(), body.context ?? null)
      this.save(s)
      this.rearm()
      return Response.json({ ok: true })
    }
    if (url.pathname === '/exists') return this.load() ? Response.json({ ok: true }) : Response.json({ error: 'not_found' }, { status: 404 })
    if (url.pathname === '/ws') {
      if (!this.load()) return Response.json({ error: 'not_found' }, { status: 404 })
      if (connectDecision(this.counts(null)) === 'evict') {
        // DR1: the pool is full, the oldest unidentified (or spectator) socket makes room
        const victim = chooseEviction(this.poolSockets())
        if (victim === null) return Response.json({ error: 'room_full' }, { status: 429 })
        this.ctx.getWebSockets()[victim]?.close(1013, 'room full')
      }
      const pair = new WebSocketPair()
      this.ctx.acceptWebSocket(pair[1])
      pair[1].serializeAttachment({ actor: null, rate: { windowStart: 0, count: 0 }, connectedAt: Date.now() } satisfies Attachment)
      this.rearm() // the alarm also closes this socket if it never says hello (DR1)
      return new Response(null, { status: 101, webSocket: pair[0] })
    }
    if (url.pathname === '/game-ended' && req.method === 'POST') {
      const s = this.load()
      if (!s) return Response.json({ error: 'not_found' }, { status: 404 })
      const b = (await req.json()) as { matchId: string; winner?: 'A' | 'B' | null; winnerSide?: 'blue' | 'red' | null }
      const r = this.run({ type: 'gameEnded', matchId: b.matchId, winner: b.winner, winnerSide: b.winnerSide }, null)
      return Response.json(r ? { ok: false, error: r } : { ok: true }, { status: r ? 409 : 200 })
    }
    return Response.json({ error: 'not_found' }, { status: 404 })
  }

  // ------------------------------------------------------------ WebSocket

  private att(ws: WebSocket): Attachment {
    return (ws.deserializeAttachment() as Attachment | null) ?? { actor: null, rate: { windowStart: 0, count: 0 }, connectedAt: 0 }
  }

  private sendError(ws: WebSocket, code: ErrorCode): void {
    ws.send(JSON.stringify({ type: 'error', code }))
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const s = this.load()
    if (!s) return ws.close(1011, 'gone')
    const now = Date.now()
    const a = this.att(ws)
    const rc = rateCheck(a.rate, now)
    a.rate = rc.r
    ws.serializeAttachment(a)
    if (rc.verdict === 'abuse') return ws.close(1008, 'rate')
    if (rc.verdict === 'limited') return this.sendError(ws, 'rate_limited')

    const parsed = parseClientMessage(raw, new Set(s.options.champions))
    if (!parsed.ok) return this.sendError(ws, parsed.code)
    const msg = parsed.msg

    if (msg.type === 'hello') {
      if (a.actor || a.helloAt) return this.sendError(ws, 'bad_message') // one hello per socket
      // DL1: mark the socket BEFORE the awaits, in the stored attachment: the checks take up to 5 s each, and a burst of
      // new connections must not evict a member who is proving who they are
      a.helloAt = Date.now()
      ws.serializeAttachment(a)
      const r = await resolveHello(msg, this.load()!, this.auth, Date.now())
      if (!r.ok) {
        this.sendError(ws, r.code)
        return ws.close(1008, 'forbidden')
      }
      // DR1: the reserved places of team A and of the opponent's captain cannot be eaten by spectators or by sockets
      // that are not identified yet.
      if (!canAdmit(r.actor.kind as ConnKind, this.counts(ws))) {
        this.sendError(ws, 'room_full')
        return ws.close(1013, 'room full')
      }
      a.actor = r.actor
      a.helloAt = undefined
      ws.serializeAttachment(a)
      this.send(ws, r.actor)
      this.updatePresence(null)
      if (r.actor.kind === 'A') this.pushToHolders(null)
      return
    }
    if (!a.actor) return this.sendError(ws, 'hello_required')

    const ctx: Extract<MachineEvent, { type: 'msg' }>['ctx'] = {}
    const extra: RunExtra = {}
    if (msg.type === 'transferRequest') ctx.members = this.connectedMemberUids()
    if ((msg.type === 'transferAnswer' && msg.accepter) || msg.type === 'takeOver') {
      // DR2: a right moves only on a JWT valid now (the hello's one may have expired), the person's own, checked with
      // their token and never with a service key.
      ctx.reverified = a.actor.kind === 'A' && (await verifyFreshMember(this.auth, msg.jwt, a.actor.uid, s.id))
      extra.holderJwt = msg.jwt
    }
    if (msg.type === 'revokeLink') {
      extra.newToken = randomToken()
      ctx.newLinkHash = await sha256Hex(extra.newToken)
    }
    const code = this.run({ type: 'msg', actor: a.actor, msg: msg as ClientMessage, ctx }, ws, extra)
    if (code) this.sendError(ws, code)
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.updatePresence(ws)
    this.pushToHolders(ws)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.updatePresence(ws)
    this.pushToHolders(ws)
  }

  async alarm(): Promise<void> {
    if (!this.load()) return
    const now = Date.now()
    // DR1: a socket that has not said hello within 10 s is closed
    for (const w of this.liveSockets(null)) {
      const att = this.att(w)
      if (!att.actor && helloExpired(att.connectedAt, now, att.helloAt)) w.close(1008, 'hello timeout')
    }
    this.run({ type: 'alarm' }, null)
    this.rearm()
  }

  // ------------------------------------------------------------ plumbing

  private liveSockets(except: WebSocket | null): WebSocket[] {
    // a socket just accepted can still read CONNECTING until its 101 response is out: it counts as live
    return this.ctx.getWebSockets().filter((w) => w !== except && w.readyState <= WebSocket.READY_STATE_OPEN)
  }

  /** Sockets by class, without `except` (the socket that is saying hello). */
  private counts(except: WebSocket | null): Counts {
    const c: Counts = { pending: 0, spectator: 0, A: 0, captainB: 0 }
    for (const w of this.liveSockets(except)) {
      const act = this.att(w).actor
      if (!act) c.pending++
      else if (act.kind === 'A') c.A++
      else if (act.kind === 'captainB') c.captainB++
      else c.spectator++
    }
    return c
  }

  /** The pool (unidentified sockets and spectators) with a stable index into getWebSockets(). */
  private poolSockets(): PoolSocket[] {
    const out: PoolSocket[] = []
    this.ctx.getWebSockets().forEach((w, id) => {
      if (w.readyState > WebSocket.READY_STATE_OPEN) return
      const att = this.att(w)
      if (!att.actor) out.push({ id, connectedAt: att.connectedAt, kind: att.helloAt ? 'helloing' : null })
      else if (att.actor.kind === 'spectator') out.push({ id, connectedAt: att.connectedAt, kind: 'spectator' })
    })
    return out
  }

  /** One alarm: the next machine deadline, or the earliest hello deadline of an unidentified socket. */
  private rearm(): void {
    const s = this.load()
    if (!s) return
    let at = nextAlarmAt(s) ?? Infinity
    for (const w of this.liveSockets(null)) {
      const att = this.att(w)
      if (!att.actor) at = Math.min(at, helloDeadline(att.connectedAt, att.helloAt))
    }
    if (at !== Infinity) void this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1))
  }

  private connectedMemberUids(): string[] {
    const out: string[] = []
    for (const w of this.liveSockets(null)) {
      const act = this.att(w).actor
      if (act?.kind === 'A' && !out.includes(act.uid)) out.push(act.uid)
    }
    return out
  }

  private updatePresence(closing: WebSocket | null): void {
    const s = this.load()
    if (!s || s.phase === 'recorded') return
    const connected = this.liveSockets(closing).some((w) => {
      const act = this.att(w).actor
      return act?.kind === 'A' && act.uid === s.holderUid
    })
    this.run({ type: 'presence', holderConnected: connected }, null)
  }

  private send(ws: WebSocket, actor: Actor): void {
    const s = this.load()!
    ws.send(JSON.stringify(snapshotFor(s, actor, Date.now(), this.connectedMemberUids())))
  }

  /** The holder's list of people who can receive the draft changes when someone of team A comes or goes. */
  private pushToHolders(closing: WebSocket | null): void {
    const s = this.load()
    if (!s) return
    for (const w of this.liveSockets(closing)) {
      const act = this.att(w).actor
      if (act?.kind === 'A' && act.uid === s.holderUid) this.send(w, act)
    }
  }

  /**
   * Files the series in the journal (lot 6): the payload is built from the state as it is now (the machine refuses every
   * correction while the call is in flight), sent to the Edge Function, and the answer goes back to the machine.
   */
  private startRecord(by: 'holder' | 'auto'): void {
    const s = this.load()!
    const payload = buildRecord(s)
    const req = payload.games.length === 0 ? ({ kind: 'skip' } as const) : buildRecordRequest(this.env, payload)
    if (req.kind === 'call') {
      this.ctx.waitUntil(
        fetch(req.url, { ...req.init, signal: AbortSignal.timeout(15_000) })
          .then((r) => { if (!recordSucceeded(r.status)) console.error(`draft-record ${r.status}`); return recordSucceeded(r.status) })
          .catch(() => { console.error('draft-record unreachable'); return false })
          .then((ok) => this.finishRecord(ok, by)),
      )
      return
    }
    if (req.kind === 'misconfigured') console.error('draft-record: SUPABASE_URL or DRAFT_RECORD_SECRET is missing')
    // nothing to file (no game reached its lanes) or local test mode: settled right after the current effects
    this.ctx.waitUntil(Promise.resolve().then(() => this.finishRecord(req.kind === 'skip', by)))
  }

  private finishRecord(ok: boolean, by: 'holder' | 'auto'): void {
    if (!this.load()) return
    this.run({ type: 'recorded', ok }, null)
    if (!ok && by === 'holder') {
      const s = this.load()!
      for (const w of this.liveSockets(null)) {
        const act = this.att(w).actor
        if (act?.kind === 'A' && act.uid === s.holderUid) this.sendError(w, 'record_failed')
      }
    }
  }

  /** Runs the machine, persists, applies the effects. Returns the error code of a rejected event. */
  private run(ev: MachineEvent, origin: WebSocket | null, extra: RunExtra = {}): ErrorCode | null {
    const prev = this.load()!
    const r = reduce(prev, ev, Date.now(), secureRand)
    if (r.error) return r.error
    if (r.state !== prev) this.save(r.state)
    this.apply(r.effects, origin, extra)
    return null
  }

  private apply(effects: Effect[], origin: WebSocket | null, extra: RunExtra): void {
    const s = this.load()!
    for (const e of effects) {
      switch (e.kind) {
        case 'broadcast':
          for (const w of this.liveSockets(null)) {
            const actor = this.att(w).actor
            if (actor) this.send(w, actor)
          }
          break
        case 'locked':
          for (const w of this.liveSockets(null)) if (this.att(w).actor) w.send(JSON.stringify({ type: 'locked', game: e.game, step: e.step }))
          break
        case 'alarm':
          this.rearm()
          break
        case 'closeLinks':
          for (const w of this.liveSockets(null)) {
            const act = this.att(w).actor
            if (!act) continue
            const hit = e.link === 'all' ? act.kind !== 'A' : e.link === 'adverse' ? act.kind === 'captainB' : act.kind === 'spectator'
            if (hit) w.close(1008, 'link closed')
          }
          break
        case 'newLink':
          if (origin && extra.newToken) origin.send(JSON.stringify({ type: 'linkRegenerated', link: e.link, token: extra.newToken }))
          break
        case 'writeHolder': {
          // The Edge Function draft-holder records it in Supabase (no service key here). Best effort: the room stays
          // the authority, a failed call only leaves the column behind until the next change.
          const req = buildHolderRequest(this.env, s.id, e.uid, extra.holderJwt)
          if (req) {
            this.ctx.waitUntil(
              fetch(req.url, req.init)
                .then((r) => { if (!r.ok) console.error(`draft-holder ${r.status}`) })
                .catch(() => console.error('draft-holder unreachable')),
            )
          }
          break
        }
        case 'record':
          this.startRecord(e.by)
          break
        case 'erase':
          for (const w of this.ctx.getWebSockets()) w.close(1001, 'series erased')
          void this.ctx.storage.deleteAll()
          this.cache = null
          return
        case 'penaltyProposal':
        case 'seriesEnded':
          break // the proposal travels inside the state
      }
    }
  }
}
