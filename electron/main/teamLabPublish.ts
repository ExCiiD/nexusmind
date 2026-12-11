/**
 * 05/12/2026 · Team Mistake Lab, the sending side (src/lib/teamMistakeLabCore.ts, migration
 * supabase/migrations/20261205230000_team_mistake_lab.sql).
 *
 * For each group where I am a roster player (starter or sub) and share my reviews: my games of the last 90 days whose
 * Riot match is on this PC (MatchCache: no Riot call here), my side of each, and only those with at least
 * TEAM_LAB_MIN_PLAYERS roster players on it. Their mistakes (the solo Lab's occurrences: tiers, garbage time, the
 * « I tag my mistakes myself » setting respected) go up as minimal lines; the server checks the rule again. A game is
 * sent again only when its lines changed (signature kept in userData). Runs a few minutes after start, every 30
 * minutes, and when the Team Lab page opens. While the migration is not applied, nothing is tried for an hour.
 *
 * 11/12 (« Labo d'équipe : tout le roster », migration 20261211120000): for each of those games, the mistakes of the
 * other roster players on my side who allow it (`detect` in the roster) are detected here from the same match and
 * timeline (teamLabPeer.ts) and sent with submit_team_lab_peer_game. Their own line, when their app sends one, wins.
 */
import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getPrisma } from './database'
import { getSupabase, getSessionUserId } from './cloud/supabase'
import { listMistakeOccurrences } from './ipc/mistakes.ipc'
import { isSharedUnavailable } from '../../src/lib/weeklyAwardsSharedCore'
import { timelineFromRow } from './matchStore'
import { teamContextForMatch } from './teamContext'
import { peerOccurrences, type PeerTag } from './teamLabPeer'
import {
  fetchTeamLabRoster,
  payloadSignature,
  peerTargets,
  sideOfMatch,
  submitTeamLabGame,
  submitTeamLabPeerGame,
  teamLabPayload,
  type TeamLabRoster,
} from '../../src/lib/teamMistakeLabCore'

const WINDOW_DAYS = 90
const UNAVAILABLE_RETRY_MS = 60 * 60_000
const EVERY_MS = 30 * 60_000
const START_DELAY_MS = 3 * 60_000

let unavailableUntil = 0
let running: Promise<number> | null = null

const statePath = () => join(app.getPath('userData'), 'team-lab-sent.json')
type SentState = Record<string, string> // `${groupId}|${matchId}` (mine) or `${groupId}|${matchId}|${userId}` (a teammate's) → signature

/** A peer send the server will refuse for as long as nothing changes on its side (not retried until the lines change). */
const PEER_FINAL = /TARGET_|NOT_TARGET_GAME|NOT_MY_GAME|NOT_A_TEAM_GAME|SELF|BAD_GAME|BAD_MISTAKES|NO_CONSENT|NOT_A_ROSTER_PLAYER/
/** Cyber TL4: 300 teammate sends per hour; past it, the teammates' pass waits for the next run. */
const PEER_RATE = /RATE_LIMITED/

async function readState(): Promise<SentState> {
  try { return JSON.parse(await readFile(statePath(), 'utf-8')) as SentState } catch { return {} }
}
async function writeState(s: SentState): Promise<void> {
  await mkdir(dirname(statePath()), { recursive: true }).catch(() => {})
  await writeFile(statePath(), JSON.stringify(s)).catch(() => {})
}

async function myGroups(uid: string): Promise<string[]> {
  const { data, error } = await getSupabase().from('group_members').select('group_id').eq('user_id', uid)
  if (error) throw error
  return (data ?? []).map((r: { group_id: string }) => r.group_id)
}

async function sharesReviews(groupId: string, uid: string): Promise<boolean> {
  const { data } = await getSupabase().from('group_sharing').select('share_reviews').eq('group_id', groupId).eq('user_id', uid).maybeSingle()
  return (data as { share_reviews?: boolean } | null)?.share_reviews !== false
}

/** Sends my team games of one group (or of all my groups); answers the number of games sent. */
export function syncTeamLab(onlyGroup: string | null = null): Promise<number> {
  if (running) return running
  running = run(onlyGroup).finally(() => { running = null })
  return running
}

async function run(onlyGroup: string | null): Promise<number> {
  if (Date.now() < unavailableUntil) return 0
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return 0
  const groups = onlyGroup ? [onlyGroup] : await myGroups(uid).catch(() => [])
  if (groups.length === 0) return 0

  const prisma = getPrisma()
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000)
  const games = await prisma.game.findMany({
    where: { gameEndAt: { gte: since } },
    select: { id: true, matchId: true, recording: { select: { id: true } } },
  })
  if (games.length === 0) return 0
  const occ = await listMistakeOccurrences({ days: WINDOW_DAYS + 30 })
  const occByGame = new Map<string, typeof occ>()
  for (const o of occ) occByGame.set(o.game.id, [...(occByGame.get(o.game.id) ?? []), o])
  // Match bodies on this PC only.
  const bodies = new Map<string, unknown>()
  for (const row of await prisma.matchCache.findMany({ where: { matchId: { in: games.map((g) => g.matchId) } }, select: { matchId: true, matchJson: true } })) {
    try { bodies.set(row.matchId, JSON.parse(row.matchJson)) } catch { /* unreadable: skipped */ }
  }

  // 11/12: the timelines (compressed on this PC) and the tag catalogue, read once, only for the teammates' detection.
  const timelines = new Map<string, unknown>()
  const timelineOf = async (matchId: string): Promise<unknown> => {
    if (timelines.has(matchId)) return timelines.get(matchId)
    const row = await prisma.matchCache.findUnique({ where: { matchId }, select: { timelineJson: true } })
    const json = row ? timelineFromRow(prisma, matchId, row.timelineJson) : null
    let parsed: unknown = null
    try { parsed = json ? JSON.parse(json) : null } catch { /* unreadable: no detection */ }
    timelines.set(matchId, parsed)
    return parsed
  }
  let tags: Map<string, PeerTag> | null = null
  const tagOf = async () => {
    if (!tags) tags = new Map((await prisma.mistakeTag.findMany({ where: { archivedAt: null } })).map((t) => [t.slug, { id: t.id, slug: t.slug, label: t.label, category: t.category, color: t.color ?? null }]))
    return tags
  }

  const state = await readState()
  let sent = 0
  // Cyber TL4: once the server says RATE_LIMITED, no more teammate sends this run (my own games still go).
  let peersPaused = false
  for (const groupId of groups) {
    let roster: TeamLabRoster | null
    try {
      roster = await fetchTeamLabRoster(getSupabase(), groupId)
    } catch (err) {
      if (isSharedUnavailable(err)) { unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS; return sent }
      console.warn('[team-lab] roster read failed:', (err as Error)?.message ?? err)
      continue
    }
    if (!roster?.me) continue
    if (!(await sharesReviews(groupId, uid).catch(() => false))) continue
    const myPuuids = roster.players.find((p) => p.key === roster!.me)?.puuids ?? []
    if (myPuuids.length === 0) continue
    for (const g of games) {
      const side = sideOfMatch(bodies.get(g.matchId), myPuuids)
      if (!side) continue
      const payload = teamLabPayload(g.matchId, side, roster.players, occByGame.get(g.id) ?? [], !!g.recording, Date.now(), roster.min)
      if (!payload) continue
      const key = `${groupId}|${g.matchId}`
      const sig = payloadSignature(payload)
      if (state[key] !== sig) {
        try {
          await submitTeamLabGame(getSupabase(), groupId, payload)
          state[key] = sig
          sent++
        } catch (err) {
          if (isSharedUnavailable(err)) { unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS; break }
          // NOT_A_TEAM_GAME / GAME_MISMATCH / NO_CONSENT…: not retried until the lines change.
          state[key] = sig
          console.warn('[team-lab] game not stored:', g.matchId, (err as Error)?.message ?? err)
        }
      }

      // 11/12: my teammates on that side who allow it (their own app's line wins on the server). The detection runs
      // again only when the teammates allowed or the app's version (its detectors) change.
      const targets = peerTargets(side.allies, roster.players, uid)
      const peersKey = `${key}|peers`
      const peersSig = `${app.getVersion()}:${targets.map((x) => x.userId).sort().join(',')}`
      if (peersPaused || targets.length === 0 || state[peersKey] === peersSig) continue
      let peersDone = true
      const body = bodies.get(g.matchId) as any
      const timeline = await timelineOf(g.matchId)
      if (!body || !timeline) { state[peersKey] = peersSig; continue }
      const teamContext = await teamContextForMatch(g.matchId, body).catch(() => true)
      const catalogue = await tagOf()
      for (const target of targets) {
        const tSide = sideOfMatch(body, target.puuids)
        if (!tSide) continue
        let occ
        try { occ = peerOccurrences(body, timeline, target.puuids, teamContext, (s) => catalogue.get(s)) } catch (err) {
          console.warn('[team-lab] teammate detection failed:', g.matchId, (err as Error)?.message ?? err)
          continue
        }
        const p = teamLabPayload(g.matchId, tSide, roster.players, occ, false, Date.now(), roster.min)
        if (!p) continue
        const pKey = `${groupId}|${g.matchId}|${target.userId}`
        const pSig = payloadSignature(p)
        if (state[pKey] === pSig) continue
        try {
          const r = await submitTeamLabPeerGame(getSupabase(), groupId, target.userId!, p)
          state[pKey] = pSig
          if (r.stored) sent++
        } catch (err) {
          if (isSharedUnavailable(err)) { peersDone = false; break }
          if (PEER_RATE.test(String((err as Error)?.message ?? err))) { peersDone = false; peersPaused = true; break }
          const msg = String((err as Error)?.message ?? err)
          // A refusal that stays true (consent, roster, the game) is not retried until the lines change; a quota or a
          // network error is retried at the next run.
          if (PEER_FINAL.test(msg)) state[pKey] = pSig
          else peersDone = false
          console.warn('[team-lab] teammate game not stored:', g.matchId, msg)
        }
      }
      if (peersDone) state[peersKey] = peersSig
    }
  }
  await writeState(state)
  return sent
}

/** A first send a few minutes after start, then every 30 minutes. */
export function startTeamLabSchedule(): void {
  const tick = () => { void syncTeamLab().catch((err) => console.warn('[team-lab] sync failed:', (err as Error)?.message ?? err)) }
  setTimeout(() => { tick(); setInterval(tick, EVERY_MS) }, START_DELAY_MS)
}

/** My local recording of each match (to rewatch my own mistakes from the Team Lab). */
export async function myRecordingsByMatch(matchIds: readonly string[]): Promise<Record<string, string>> {
  if (matchIds.length === 0) return {}
  const rows = await getPrisma().game.findMany({ where: { matchId: { in: [...matchIds] } }, select: { matchId: true, recording: { select: { id: true } } } })
  return Object.fromEntries(rows.filter((r) => r.recording?.id).map((r) => [r.matchId, r.recording!.id]))
}
