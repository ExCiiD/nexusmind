/**
 * Lot 23: Back's run (replayKeepStatus, pushed again by onReplayKeepChanged) and what each replay is for the player:
 * its champion and date (the History's cached games), its team session (same lookup as the History), its outside
 * series (externalGet), and the video it was kept as. Shown only when the preload exposes replayKeepStatus
 * (src/lib/featureFlags.ts: shipped, or ASCEND_FEATURES on this PC); the renderer never reads the flag itself.
 */
import { useEffect, useMemo, useState } from 'react'
import type { ReplayKeepApi, ReplayKeepView } from '@/lib/replayKeep'
import type { ExternalRoflApi, ExternalSeriesView } from '@/lib/externalRofl'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { HISTORY_KEY, fetchHistory } from '@/lib/pageQueries'
import { useCollab } from '@/hooks/useCollab'
import { useTeamSessionOfMatch } from '@/pages/History/useTeamSessionOfMatch'
import { useRecordings } from '@/components/TeamSession/PlayerTimelineBlocks'
import { sessionHref } from '@/pages/TeamSessions/sessionLinks'
import type { KeepLabel } from './keepView'

export const keepApi = (): ReplayKeepApi => (typeof window !== 'undefined' ? (window.api as unknown as ReplayKeepApi) : {})
/** The preload exposes the run (feature on, desktop). */
export const keepEnabled = () => typeof keepApi().replayKeepStatus === 'function'

export function useReplayKeep() {
  const [view, setView] = useState<ReplayKeepView | null>(null)
  const [failed, setFailed] = useState(false)
  const on = keepEnabled()
  useEffect(() => {
    if (!on) return undefined
    let alive = true
    keepApi().replayKeepStatus!().then((v) => { if (alive) setView(v) }).catch(() => { if (alive) setFailed(true) })
    const off = keepApi().onReplayKeepChanged?.((v) => { if (alive) setView(v) })
    const offProgress = keepApi().onReplayKeepProgress?.((running) => { if (alive) setView((v) => (v ? { ...v, running } : v)) })
    return () => { alive = false; off?.(); offProgress?.() }
  }, [on])
  const reload = async () => { const v = await keepApi().replayKeepStatus?.().catch(() => null); if (v) setView(v) }
  return { on, view, failed, reload }
}

interface HistoryGame { gameId: string | null; matchId: string; champion: string; gameEndAt: string; duration: number }

/** The label of every replay the run mentions (key → what it is and where its video goes). */
export function useKeepLabels(view: ReplayKeepView | null): Map<string, KeepLabel> {
  const all = useMemo(() => (view ? [...view.ending, ...view.lost, ...view.queue.map((q) => q.candidate).filter((c): c is NonNullable<typeof c> => !!c)] : []), [view])
  const history = useCachedQuery<HistoryGame[]>(view ? HISTORY_KEY : null, () => fetchHistory() as Promise<HistoryGame[]>)
  const byMatch = useMemo(() => new Map((history.data ?? []).map((g) => [g.matchId, g])), [history.data])
  const mine = useMemo(() => all.filter((c) => c.matchId && byMatch.has(c.matchId)).map((c) => byMatch.get(c.matchId!)!), [all, byMatch])
  const { groups } = useCollab()
  const groupIds = useMemo(() => groups.map((g) => g.id), [groups])
  const teamOf = useTeamSessionOfMatch(groupIds, mine)
  const recordings = useRecordings(useMemo(() => mine.map((g) => g.gameId).filter((x): x is string => !!x), [mine]))
  const external = useExternalGames(all.some((c) => c.source === 'external'))

  return useMemo(() => {
    const out = new Map<string, KeepLabel>()
    for (const c of all) {
      if (c.source === 'external' && c.externalGameId) {
        const hit = external.get(c.externalGameId)
        out.set(c.key, hit
          ? { title: `${hit.series.name} · G${hit.index}`, champion: hit.champion, date: hit.date, team: false, href: `/external/${encodeURIComponent(hit.series.id)}`, recordingId: hit.recordingId }
          : { title: null, champion: null, date: null, team: false, href: null, recordingId: null })
        continue
      }
      const g = c.matchId ? byMatch.get(c.matchId) : undefined
      const team = c.matchId ? teamOf.get(c.matchId) : undefined
      out.set(c.key, {
        title: team ? (team.opponent ? `vs ${team.opponent}` : team.title) : null,
        champion: g?.champion ?? null, date: g?.gameEndAt ?? null, team: !!team,
        href: team ? sessionHref({ sessionId: team.sessionId, calendarEventId: team.calendarEventId ?? '', eventDeleted: team.eventDeleted || !team.calendarEventId }) : g ? '/history' : null,
        recordingId: g?.gameId ? recordings[g.gameId] ?? null : null,
      })
    }
    return out
  }, [all, external, byMatch, teamOf, recordings])
}

/** Every outside game (Lot 21) by id: its series, its rank, the followed team's top player's champion, its kept video. */
function useExternalGames(needed: boolean) {
  const [map, setMap] = useState(new Map<string, { series: ExternalSeriesView; index: number; champion: string | null; date: string | null; recordingId: string | null }>())
  useEffect(() => {
    const a = window.api as unknown as ExternalRoflApi
    if (!needed || !a.externalList || !a.externalGet) return undefined
    let alive = true
    void (async () => {
      const out = new Map<string, { series: ExternalSeriesView; index: number; champion: string | null; date: string | null; recordingId: string | null }>()
      for (const s of await a.externalList!().catch(() => [])) {
        const v = await a.externalGet!(s.id).catch(() => null)
        if (!v) continue
        ;[...v.games].sort((x, y) => x.position - y.position).forEach((g, i) => {
          const ours = g.players.filter((p) => p.teamId === g.ourTeamId)
          out.set(g.id, { series: v, index: i + 1, champion: (ours[0] ?? g.players[0])?.championName ?? null, date: g.fileDate, recordingId: g.videoRecordingId ?? null })
        })
      }
      if (alive) setMap(out)
    })()
    return () => { alive = false }
  }, [needed])
  return map
}
