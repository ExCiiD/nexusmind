/**
 * #40 § 10 (docs/DESIGN_STATE.md): a team game's objectives and gold curve, read from its match-v5 timeline, and the
 * averages of the Objectives tab. Pure, shared by the desktop and the web (the platform fetches the match and the
 * timeline, this does the rest), so both show the same numbers. Also meant for features 4, 7 and 8 of
 * docs/PROPOSITION_ANALYSTE.md.
 *
 * Unlike electron/main/eventExtractor.ts (one player's events), everything here is per TEAM: an objective is ours when
 * the killer's team is our side (killerTeamId, else the killer's participant team).
 */
import type {
  ObjectiveKind, TeamGameSource, TeamGameTimeline, TeamObjectivesFilters, TeamObjectivesSummary, TeamSide, TeamTimelineEvent,
} from './analyst'
import { objectiveRules, hasCurrentObjectiveRules } from './microReview/objectiveRules'
import { wardFigures, wardReads } from './microReview/wardReads'
import { buildLedgerTrack } from './microReview/ledgerCore'
import { minimapPointsOf } from './microReview/positionTrack'
import { deathReads, enemyJungleCsSeries, fightReads } from './microReview/sessionSheetRules'
import type { TimelineKillEvent, TimelineObjectiveEvent, TimelinePlateEvent, TimelinePlayerSeries, TimelinePlayers, TimelineWardEvent } from './playerSessionStatsCore'

/** Bump when the extraction changes: summaries cached with an older version are extracted again. */
export const TEAM_TIMELINE_VERSION = 1
/** Version of the per-player block (v2: levels, CS per minute, objective events). An older block is extracted again on demand. */
export const PLAYERS_BLOCK_VERSION = 2
/** Minutes of the gold curve (0..30). */
export const GOLD_CURVE_MINUTES = 30
/** Under this many games the tiles are shown dimmed (§ 10). */
export const LOW_SAMPLE_GAMES = 5

export interface ExtractMeta {
  gameId: string
  matchId: string
  source: TeamGameSource
  /** Our side: 100 = blue, 200 = red. */
  ourTeamId: 100 | 200
  opponentName: string | null
}

const DRAGON_SUBTYPES: Record<string, string> = {
  FIRE_DRAGON: 'FIRE', WATER_DRAGON: 'WATER', EARTH_DRAGON: 'EARTH', AIR_DRAGON: 'AIR', HEXTECH_DRAGON: 'HEXTECH', CHEMTECH_DRAGON: 'CHEMTECH',
}

const sideOf = (teamId: 100 | 200): TeamSide => (teamId === 100 ? 'blue' : 'red')

/** "16.22" from "16.22.734.1234"; '' when unknown. */
export function patchOf(gameVersion: unknown): string {
  const parts = String(gameVersion ?? '').split('.')
  return parts.length >= 2 && parts[0] && parts[1] ? `${parts[0]}.${parts[1]}` : ''
}

/**
 * Void Grubs a game offers: one camp of 3 at 8:00, without a respawn (docs/moteur/DONNEES_JEU_2026.md). On the cached games:
 * 2.93 taken per game.
 */
export const GRUBS_PER_GAME = 3

/**
 * A game reduced to the Objectives tab's needs. `timeline` is the match-v5 timeline (frames of one minute), `match`
 * the match itself. Returns null when the timeline has no frames.
 */
export function extractTeamTimeline(match: any, timeline: any, meta: ExtractMeta): TeamGameTimeline | null {
  const frames: any[] = timeline?.info?.frames ?? []
  if (frames.length === 0) return null
  const info = match?.info ?? {}
  const participants: any[] = info.participants ?? []
  const teamOfParticipant = new Map<number, number>()
  for (const p of participants) if (typeof p.participantId === 'number') teamOfParticipant.set(p.participantId, p.teamId)
  // Timelines list participants too; fall back to 1-5 blue, 6-10 red.
  const teamOf = (pid: number | undefined): number | null => {
    if (!pid) return null
    return teamOfParticipant.get(pid) ?? (pid >= 1 && pid <= 5 ? 100 : pid >= 6 && pid <= 10 ? 200 : null)
  }
  const us = meta.ourTeamId

  const events: TeamTimelineEvent[] = []
  let firstBloodSeen = false
  for (const frame of frames) {
    for (const e of frame.events ?? []) {
      const atSec = Math.round((e.timestamp ?? 0) / 1000)
      if (e.type === 'ELITE_MONSTER_KILL') {
        const team = e.killerTeamId ?? teamOf(e.killerId)
        if (team !== 100 && team !== 200) continue
        const ours = team === us
        switch (e.monsterType) {
          case 'DRAGON':
            if (e.monsterSubType === 'ELDER_DRAGON') events.push({ kind: 'elder', atSec, ours })
            else events.push({ kind: 'dragon', atSec, ours, subType: DRAGON_SUBTYPES[e.monsterSubType] ?? e.monsterSubType })
            break
          case 'BARON_NASHOR': events.push({ kind: 'baron', atSec, ours }); break
          case 'RIFTHERALD': events.push({ kind: 'herald', atSec, ours }); break
          case 'HORDE': {
            // One event per grub: kills of the same team within 30 s are one take of the camp.
            const last = [...events].reverse().find((x) => x.kind === 'grubs')
            if (last && last.ours === ours && atSec - last.atSec <= 30) last.count = (last.count ?? 1) + 1
            else events.push({ kind: 'grubs', atSec, ours, count: 1 })
            break
          }
        }
      } else if (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING') {
        // teamId is the team that LOST the tower.
        if (e.teamId !== 100 && e.teamId !== 200) continue
        const lane = String(e.laneType ?? '').replace(/_LANE$/, '') as 'TOP' | 'MID' | 'BOT'
        events.push({
          kind: 'tower', atSec, ours: e.teamId !== us,
          subType: String(e.towerType ?? '').replace(/_TURRET$/, '') || undefined,
          ...(lane === 'TOP' || lane === 'MID' || lane === 'BOT' ? { lane } : {}),
        })
      } else if (e.type === 'CHAMPION_KILL' && !firstBloodSeen) {
        const victimTeam = teamOf(e.victimId)
        if (victimTeam !== 100 && victimTeam !== 200) continue
        firstBloodSeen = true
        // An execution (killerId 0) still gives first blood to the victim's enemies.
        events.push({ kind: 'firstBlood', atSec, ours: victimTeam !== us })
      }
    }
  }
  events.sort((a, b) => a.atSec - b.atSec)

  const goldDiffByMinute = frames.map((frame) => {
    let ours = 0
    let theirs = 0
    for (const [pid, pf] of Object.entries<any>(frame.participantFrames ?? {})) {
      const team = teamOf(Number(pid))
      if (team === us) ours += pf?.totalGold ?? 0
      else if (team) theirs += pf?.totalGold ?? 0
    }
    return ours - theirs
  })

  const playersBlock = extractTimelinePlayers(frames, (pid) => teamOf(pid), us, { lcu: match?.metadata?.dataVersion === 'lcu' || timeline?.metadata?.dataVersion === 'lcu' })
  if (playersBlock) {
    // 03/12: the positions of this reading: the minimap of a recording of this game (registered on the desktop), or the
    // timeline alone. A 'timeline' summary is read again once the minimap becomes readable (wantsMinimapReread).
    playersBlock.positions = minimapPointsOf(meta.matchId) || minimapPointsOf(match?.metadata?.matchId) ? 'minimap' : 'timeline'
    let track: ReturnType<typeof buildLedgerTrack> = null
    try { track = buildLedgerTrack(match, timeline) } catch { /* the readings below stay unknown */ }
    // Prio / crossmap / duo (27/11/2026): read from the raw timeline now, since the summary keeps no enemy positions. Never blocks the summary.
    let rules: ReturnType<typeof objectiveRules> = null
    try { rules = objectiveRules(match, timeline, us, track); if (rules) playersBlock.objectiveRules = rules } catch { /* the figures stay unknown */ }
    // Wards read (02/12): small per-player figures, never the ward list (the summary is shared). 03/12: a source without
    // ward events (custom games read by the client) gives none: unknown, never zeros.
    playersBlock.wardFigures = {}
    if (playersBlock.sources?.wards) {
      try {
        const reads = wardReads(match, timeline, { rules: { [us]: rules } as Partial<Record<100 | 200, typeof rules>> })
        if (reads) {
          playersBlock.wardFigures = Object.fromEntries((info.participants ?? []).filter((p: any) => p.teamId === us).map((p: any) => [String(p.participantId), wardFigures(reads, { pid: p.participantId })]))
        }
      } catch { /* the ward figures stay unknown */ }
    }
    // 03/12 (RAPPORT_03-12_fiches_session.md): how each of our deaths reads, and the enemy jungle CS of our players.
    if (!track) playersBlock.fights = []
    if (track) {
      try { playersBlock.deathReads = deathReads(track, us).map(({ t, pid, read, nearest }) => ({ t: rounded(t), pid, read, nearest })) } catch { /* fallback rule at read time */ }
      // 05/12: the fights (teamfights / skirmishes, won / lost / even), for « À revoir » and « Fights non convertis ».
      try {
        playersBlock.fights = fightReads(track, us, { objectives: playersBlock.objectives ?? [], plates: playersBlock.plates ?? [] })
          .map((f) => ({ ...f, t0: rounded(f.t0), t1: rounded(f.t1) }))
      } catch { playersBlock.fights = [] /* never read again in a loop: no fight listed */ }
      try {
        for (const s of playersBlock.players) if (s.teamId === us) s.ejcs = enemyJungleCsSeries(track, s.pid, us)
      } catch { /* camps stay unknown */ }
    }
  }
  const ourTeam = (info.teams ?? []).find((t: any) => t.teamId === us)
  const start = info.gameStartTimestamp ?? info.gameCreation
  return {
    version: TEAM_TIMELINE_VERSION,
    gameId: meta.gameId,
    matchId: meta.matchId,
    playedAt: typeof start === 'number' ? new Date(start).toISOString() : new Date(0).toISOString(),
    durationSec: Number(info.gameDuration ?? 0),
    source: meta.source,
    side: sideOf(us),
    win: !!(ourTeam?.win ?? participants.find((p) => p.teamId === us)?.win),
    opponentName: meta.opponentName,
    patch: patchOf(info.gameVersion),
    grubsAvailable: GRUBS_PER_GAME,
    events,
    goldDiffByMinute,
    // Per-player series for the individual stats (optional: summaries cached before it do not have it).
    ...(playersBlock ? { players: playersBlock } : {}),
  }
}

const rounded = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0)

/** `players` block of the timeline summary, from the raw match-v5 timeline frames. Null without participant frames. */
export function extractTimelinePlayers(frames: any[], teamOf: (pid: number) => number | null, ourTeamId: 100 | 200, opts: { lcu?: boolean } = {}): TimelinePlayers | null {
  const byPid = new Map<number, TimelinePlayerSeries>()
  frames.forEach((frame, i) => {
    for (const [key, pf] of Object.entries<any>(frame.participantFrames ?? {})) {
      const pid = Number(pf?.participantId ?? key)
      const team = teamOf(pid)
      if (team !== 100 && team !== 200) continue
      let s = byPid.get(pid)
      if (!s) {
        s = { pid, teamId: team, xp: [], gold: [], ...(team === ourTeamId ? { x: [], y: [] } : {}) }
        byPid.set(pid, s)
      }
      // A missing frame repeats the previous value (never invents a 0 in the middle of a curve).
      s.lvl = s.lvl ?? []; s.cs = s.cs ?? []
      s.lvl[i] = typeof pf?.level === 'number' ? rounded(pf.level) : (s.lvl[i - 1] ?? 1)
      s.cs[i] = typeof pf?.minionsKilled === 'number' || typeof pf?.jungleMinionsKilled === 'number'
        ? rounded(pf.minionsKilled) + rounded(pf.jungleMinionsKilled) : (s.cs[i - 1] ?? 0)
      s.xp[i] = typeof pf?.xp === 'number' ? rounded(pf.xp) : (s.xp[i - 1] ?? 0)
      s.gold[i] = typeof pf?.totalGold === 'number' ? rounded(pf.totalGold) : (s.gold[i - 1] ?? 0)
      if (s.x && s.y) {
        const pos = pf?.position
        s.x[i] = typeof pos?.x === 'number' ? rounded(pos.x) : (s.x[i - 1] ?? 0)
        s.y[i] = typeof pos?.y === 'number' ? rounded(pos.y) : (s.y[i - 1] ?? 0)
      }
    }
  })
  if (byPid.size === 0) return null
  const kills: TimelineKillEvent[] = []
  for (const frame of frames) for (const e of frame.events ?? []) {
    if (e.type !== 'CHAMPION_KILL' || typeof e.victimId !== 'number') continue
    kills.push({
      t: rounded(e.timestamp), killer: typeof e.killerId === 'number' ? e.killerId : 0, victim: e.victimId,
      assists: Array.isArray(e.assistingParticipantIds) ? e.assistingParticipantIds.filter((a: unknown) => typeof a === 'number') : [],
      x: typeof e.position?.x === 'number' ? rounded(e.position.x) : null, y: typeof e.position?.y === 'number' ? rounded(e.position.y) : null,
    })
  }
  kills.sort((a, b) => a.t - b.t)
  const objectives = extractObjectiveEvents(frames, teamOf)
  const wards = extractWardEvents(frames, (pid) => teamOf(pid) === ourTeamId)
  const plates = extractPlateEvents(frames, teamOf)
  // 03/12: what the source logs. The client's timelines (custom games) have no ward and no plate event at all.
  let anyWard = false
  for (const frame of frames) for (const e of frame.events ?? []) if (e.type === 'WARD_PLACED' || e.type === 'WARD_KILL') { anyWard = true; break }
  const sources = { wards: anyWard, plates: !opts.lcu }
  return { v: PLAYERS_BLOCK_VERSION, players: [...byPid.values()].sort((a, b) => a.pid - b.pid), kills, objectives, wards, plates, sources }
}

/** Wards our team put down or destroyed (the vision setup before objectives). `isOurs(pid)`: the player is on our team. */
export function extractWardEvents(frames: any[], isOurs: (pid: number) => boolean): TimelineWardEvent[] {
  const out: TimelineWardEvent[] = []
  for (const frame of frames) for (const e of frame.events ?? []) {
    if (e.type === 'WARD_PLACED' && typeof e.creatorId === 'number' && e.creatorId > 0 && isOurs(e.creatorId)) out.push({ t: rounded(e.timestamp), pid: e.creatorId, kind: 'place' })
    else if (e.type === 'WARD_KILL' && typeof e.killerId === 'number' && e.killerId > 0 && isOurs(e.killerId)) out.push({ t: rounded(e.timestamp), pid: e.killerId, kind: 'clear' })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** Turret plates (03/12, the « Conversion fight »): when, which lane, and the team that took it (the killer's, else the owner's enemy). */
export function extractPlateEvents(frames: any[], teamOf: (pid: number) => number | null): TimelinePlateEvent[] {
  const out: TimelinePlateEvent[] = []
  for (const frame of frames) for (const e of frame.events ?? []) {
    if (e.type !== 'TURRET_PLATE_DESTROYED' || (e.teamId !== 100 && e.teamId !== 200)) continue
    const killerTeam = typeof e.killerId === 'number' && e.killerId > 0 ? teamOf(e.killerId) : null
    const teamId: 100 | 200 = killerTeam === 100 || killerTeam === 200 ? killerTeam : e.teamId === 100 ? 200 : 100
    const lane = String(e.laneType ?? '').replace(/_LANE$/, '')
    out.push({ t: rounded(e.timestamp), teamId, killer: typeof e.killerId === 'number' ? e.killerId : 0, ...(lane === 'TOP' || lane === 'MID' || lane === 'BOT' ? { lane } : {}) })
  }
  return out.sort((a, b) => a.t - b.t)
}

/** Every objective taken, with who took it and who assisted (each player's participation). One event per grub / tower. */
export function extractObjectiveEvents(frames: any[], teamOf: (pid: number) => number | null): TimelineObjectiveEvent[] {
  const out: TimelineObjectiveEvent[] = []
  const ids = (e: any): number[] => (Array.isArray(e.assistingParticipantIds) ? e.assistingParticipantIds.filter((a: unknown) => typeof a === 'number') : [])
  for (const frame of frames) for (const e of frame.events ?? []) {
    const t = rounded(e.timestamp)
    if (e.type === 'ELITE_MONSTER_KILL') {
      const team = e.killerTeamId ?? teamOf(e.killerId)
      if (team !== 100 && team !== 200) continue
      const kind = e.monsterType === 'DRAGON' ? (e.monsterSubType === 'ELDER_DRAGON' ? 'elder' : 'dragon')
        : e.monsterType === 'BARON_NASHOR' ? 'baron' : e.monsterType === 'RIFTHERALD' ? 'herald' : e.monsterType === 'HORDE' ? 'grubs' : null
      if (!kind) continue
      out.push({ t, kind, teamId: team, killer: typeof e.killerId === 'number' ? e.killerId : 0, assists: ids(e),
        ...(kind === 'dragon' && e.monsterSubType ? { subType: String(e.monsterSubType).replace(/_DRAGON$/, '') } : {}) })
    } else if (e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING') {
      if (e.teamId !== 100 && e.teamId !== 200) continue // the team that LOST the tower
      const lane = String(e.laneType ?? '').replace(/_LANE$/, '')
      out.push({ t, kind: 'tower', teamId: e.teamId === 100 ? 200 : 100, killer: typeof e.killerId === 'number' ? e.killerId : 0, assists: ids(e),
        ...(lane === 'TOP' || lane === 'MID' || lane === 'BOT' ? { lane } : {}) })
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

/** The summary's per-player block exists and is the current version (older ones lack levels, CS and objectives). */
export function hasCurrentPlayers(v: TeamGameTimeline): boolean {
  return !!v.players && v.players.v === PLAYERS_BLOCK_VERSION
}

/** The summary has our team's ward events (kept since 27/11/2026; older summaries get them from the local raw timeline, never from Riot). */
export function hasWardEvents(v: TeamGameTimeline): boolean {
  return Array.isArray(v.players?.wards)
}

/** The summary has the prio / crossmap / duo reading of the current version (older summaries get it from the local raw timeline, never from Riot). */
export function hasObjectiveRules(v: TeamGameTimeline): boolean {
  // 02/12: a summary without the ward reads is read again too (from the local raw timeline, never Riot). 03/12: and
  // without the sources / death reads of the session sheets. 05/12: and without the fights (lost teamfights / skirmishes). The
  // block itself is the marker. 05/12: the rules went to version 7 (side-lane prio); the server accepts it once
  // 20261205190000_objective_rules_v7.sql is applied (it capped at 6, migration 20261203150000), not before.
  return hasCurrentObjectiveRules(v.players?.objectiveRules) && !!v.players?.wardFigures && !!v.players?.sources && Array.isArray(v.players?.fights)
}

/**
 * 03/12: the summary's positions came from the timeline alone but this machine now holds a minimap reading of the game
 * (desktop only: the registry is empty elsewhere). Read it again from the local raw timeline; never the reverse.
 */
export function wantsMinimapReread(v: TeamGameTimeline | null | undefined, matchId: string | null | undefined): boolean {
  return !!v?.players && v.players.positions !== 'minimap' && !!minimapPointsOf(matchId)
}

/**
 * 05/12: a game whose cached summary lacks something this code reads (players block, ward events, rules, sources, the
 * fights) or could gain this PC's minimap reading: re-extract it from the local raw timeline. Shared by the session's
 * collective stats and the « Bilan des sessions » (which read the database only before, so the lost fights never came).
 */
export function needsLocalReread(v: unknown, matchId: string | null | undefined): boolean {
  if (!isCurrentTimeline(v)) return true
  return !(hasCurrentPlayers(v) && hasWardEvents(v) && hasObjectiveRules(v) && !wantsMinimapReread(v, matchId))
}

/** A cached summary still valid for this code (else it is extracted again). */
export function isCurrentTimeline(v: unknown): v is TeamGameTimeline {
  return !!v && typeof v === 'object' && (v as TeamGameTimeline).version === TEAM_TIMELINE_VERSION
    && Array.isArray((v as TeamGameTimeline).events) && Array.isArray((v as TeamGameTimeline).goldDiffByMinute)
}

/** The games the filters keep (dates inclusive, by day). */
export function filterTeamTimelines(games: TeamGameTimeline[], f: TeamObjectivesFilters): TeamGameTimeline[] {
  const from = f.from ? Date.parse(f.from.slice(0, 10)) : -Infinity
  const to = f.to ? Date.parse(f.to.slice(0, 10)) + 86_400_000 - 1 : Infinity
  return games.filter((g) => {
    const t = Date.parse(g.playedAt)
    return t >= from && t <= to && f.sources.includes(g.source) && (f.side === 'both' || g.side === f.side)
  })
}

const avg = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const share = (hits: number, total: number): number | null => (total ? hits / total : null)
const firstOf = (g: TeamGameTimeline, kind: ObjectiveKind) => g.events.find((e) => e.kind === kind)

/** Everything the Objectives tab shows, for the games the filters keep. */
export function summarizeTeamObjectives(all: TeamGameTimeline[], filters: TeamObjectivesFilters): TeamObjectivesSummary {
  const games = filterTeamTimelines(all, filters).sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
  const n = games.length

  const patches = new Map<string, number>()
  for (const g of games) if (g.patch) patches.set(g.patch, (patches.get(g.patch) ?? 0) + 1)
  const patch = [...patches.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0]?.[0] ?? null

  // Dragons (elemental only), soul = 4 elemental dragons for one team.
  let dragonsOurs = 0, dragonsAll = 0, firstDragonOurs = 0, firstDragonGames = 0, soulsOurs = 0, soulGames = 0
  // Grubs
  const grubsTaken: number[] = []
  let firstCampOurs = 0, firstCampGames = 0, grubsAvailable = 0
  // Herald, Baron, first blood, first tower
  let heraldOurs = 0, heraldGames = 0
  const heraldTimes: number[] = []
  let baronOurs = 0, baronGames = 0, baronWins = 0, baronOursGames = 0
  let fbOurs = 0, fbGames = 0
  const fbTimes: number[] = []
  let ftOurs = 0, ftGames = 0
  const ftTimes: number[] = []
  const ftLanes = new Map<string, number>()

  for (const g of games) {
    const dragons = g.events.filter((e) => e.kind === 'dragon')
    dragonsAll += dragons.length
    dragonsOurs += dragons.filter((e) => e.ours).length
    if (dragons[0]) { firstDragonGames++; if (dragons[0].ours) firstDragonOurs++ }
    const ours = dragons.filter((e) => e.ours).length
    const theirs = dragons.length - ours
    if (ours >= 4 || theirs >= 4) { soulGames++; if (ours >= 4) soulsOurs++ }

    const grubs = g.events.filter((e) => e.kind === 'grubs')
    grubsTaken.push(grubs.filter((e) => e.ours).reduce((s, e) => s + (e.count ?? 1), 0))
    grubsAvailable = Math.max(grubsAvailable, g.grubsAvailable)
    if (grubs[0]) { firstCampGames++; if (grubs[0].ours) firstCampOurs++ }

    const herald = firstOf(g, 'herald')
    if (herald) { heraldGames++; if (herald.ours) { heraldOurs++; heraldTimes.push(herald.atSec) } }

    const barons = g.events.filter((e) => e.kind === 'baron')
    if (barons.length) {
      baronGames++
      if (barons.some((e) => e.ours)) { baronOurs++; baronOursGames++; if (g.win) baronWins++ }
    }

    const fb = firstOf(g, 'firstBlood')
    if (fb) { fbGames++; if (fb.ours) { fbOurs++; fbTimes.push(fb.atSec) } }

    const ft = firstOf(g, 'tower')
    if (ft) {
      ftGames++
      if (ft.ours) { ftOurs++; ftTimes.push(ft.atSec); if (ft.lane) ftLanes.set(ft.lane, (ftLanes.get(ft.lane) ?? 0) + 1) }
    }
  }

  const curve = (subset: TeamGameTimeline[]) =>
    Array.from({ length: GOLD_CURVE_MINUTES + 1 }, (_, m) => avg(subset.filter((g) => g.goldDiffByMinute.length > m).map((g) => g.goldDiffByMinute[m])))

  const KINDS: ObjectiveKind[] = ['firstBlood', 'tower', 'dragon', 'grubs', 'herald', 'baron', 'elder']
  const avgTimings = KINDS.map((kind) => {
    const firsts = games.map((g) => firstOf(g, kind)).filter((e): e is TeamTimelineEvent => !!e)
    return {
      kind,
      oursSec: avg(firsts.filter((e) => e.ours).map((e) => e.atSec)),
      theirsSec: avg(firsts.filter((e) => !e.ours).map((e) => e.atSec)),
    }
  }).filter((t) => t.oursSec !== null || t.theirsSec !== null)

  const mostLane = ([...ftLanes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) as 'TOP' | 'MID' | 'BOT' | null

  return {
    games: n,
    patch,
    lowSample: n < LOW_SAMPLE_GAMES,
    tiles: {
      dragons: { share: share(dragonsOurs, dragonsAll), firstDragonShare: share(firstDragonOurs, firstDragonGames), soulsOurs, soulGames },
      grubs: { avgTaken: avg(grubsTaken), available: grubsAvailable || GRUBS_PER_GAME, firstCampShare: share(firstCampOurs, firstCampGames) },
      herald: { share: share(heraldOurs, heraldGames), avgAtSec: avg(heraldTimes) },
      baron: { share: share(baronOurs, baronGames), baronToWinShare: share(baronWins, baronOursGames) },
      firstBlood: { share: share(fbOurs, fbGames), avgAtSec: avg(fbTimes) },
      firstTower: { share: share(ftOurs, ftGames), avgAtSec: avg(ftTimes), mostLane },
    },
    goldCurve: { all: curve(games), blue: curve(games.filter((g) => g.side === 'blue')), red: curve(games.filter((g) => g.side === 'red')) },
    timeline: games,
    avgTimings,
  }
}
