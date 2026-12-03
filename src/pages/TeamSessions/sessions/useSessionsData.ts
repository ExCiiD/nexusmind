/**
 * Lot 20: what the « Sessions d'équipe » tabs read besides the list and the review. Every call goes through window.api
 * as the screens already use it (teamSessionHistoryDetail, teamSessionPlayerStats, followup*); nothing new on the server.
 * Details are cached for the page's life (a preview, a note, a meeting panel opened twice reads once).
 */
import { useEffect, useMemo, useState } from 'react'
import type { TeamSessionHistoryDetail, PlayerSessionStats } from '@/lib/teamSessionHistory'
import type { Agenda, AgendaItem as BackAgendaItem, AgendaItemInput, FollowupPoint, TeamFollowupApi } from '@/lib/teamFollowup'

type Api = {
  teamSessionHistoryDetail?: (sessionId: string) => Promise<TeamSessionHistoryDetail>
  teamSessionPlayerStats?: (sessionId: string, opts?: { enrich?: boolean }) => Promise<PlayerSessionStats[]>
  teamSessionReviewGetForScope?: (sessionId: string, scope: 'session' | 'meeting') => Promise<{ id: string } | null>
  teamSessionReviewCreate?: (sessionId: string, gameId: string | null, scope: 'session', status: 'done') => Promise<string>
  teamSessionReviewUpdate?: (id: string, patch: { status: 'done' }) => Promise<void>
} & Partial<Pick<TeamFollowupApi, 'followupAgendas' | 'followupAgendaGet' | 'followupAgendaSave' | 'followupSessions' | 'followupOverview'>>
const api = () => (typeof window !== 'undefined' ? (window.api as unknown as Api) : {})

const details = new Map<string, Promise<TeamSessionHistoryDetail | null>>()
export function loadDetail(sessionId: string): Promise<TeamSessionHistoryDetail | null> {
  let p = details.get(sessionId)
  if (!p) {
    const call = api().teamSessionHistoryDetail
    p = call ? call(sessionId).catch(() => null) : Promise.resolve(null)
    details.set(sessionId, p)
    // A failure is not kept: the next opening tries again.
    void p.then((d) => { if (!d) details.delete(sessionId) })
  }
  return p
}
/** After a change (review marked done, deletion): the next read asks the server again. */
export const forgetDetails = (ids?: string[]) => { if (!ids) details.clear(); else ids.forEach((id) => details.delete(id)) }

export function useDetail(sessionId: string | null): { detail: TeamSessionHistoryDetail | null; loading: boolean } {
  const [state, setState] = useState<{ id: string | null; detail: TeamSessionHistoryDetail | null }>({ id: null, detail: null })
  useEffect(() => {
    if (!sessionId) return undefined
    let alive = true
    void loadDetail(sessionId).then((d) => { if (alive) setState({ id: sessionId, detail: d }) })
    return () => { alive = false }
  }, [sessionId])
  const ready = state.id === sessionId
  return { detail: ready ? state.detail : null, loading: !!sessionId && !ready }
}

/** Several sessions' details, 4 at a time, shown as they arrive (notes, reviews, meeting summaries). */
export function useDetails(ids: readonly string[]): Record<string, TeamSessionHistoryDetail> {
  const key = ids.join('|')
  const [map, setMap] = useState<Record<string, TeamSessionHistoryDetail>>({})
  useEffect(() => {
    let alive = true
    const list = key ? key.split('|') : []
    let next = 0
    const worker = async () => {
      while (alive && next < list.length) {
        const id = list[next++]
        const d = await loadDetail(id)
        if (alive && d) setMap((m) => (m[id] === d ? m : { ...m, [id]: d }))
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, list.length) }, worker))
    return () => { alive = false }
  }, [key])
  return map
}

/** My own stats in a session (« Ta fiche de cette session »). */
export function useMySessionStats(sessionId: string | null, me: string | null): PlayerSessionStats | null {
  const [state, setState] = useState<{ id: string | null; mine: PlayerSessionStats | null }>({ id: null, mine: null })
  useEffect(() => {
    const call = api().teamSessionPlayerStats
    if (!sessionId || !me || !call) return undefined
    let alive = true
    void call(sessionId).then((rows) => rows.find((r) => r.memberId === me) ?? null).catch(() => null)
      .then((mine) => { if (alive) setState({ id: sessionId, mine }) })
    return () => { alive = false }
  }, [sessionId, me])
  return state.id === sessionId ? state.mine : null
}

/** The agenda of a Planning event (« Ordre du jour · depuis le Planning ») and the group's points to name its lines. */
export function useMeetingAgenda(groupId: string | null, eventId: string | null): { agenda: Agenda | null; points: FollowupPoint[] } {
  const [agenda, setAgenda] = useState<{ id: string | null; value: Agenda | null }>({ id: null, value: null })
  const [points, setPoints] = useState<FollowupPoint[]>([])
  useEffect(() => {
    const call = api().followupAgendas
    if (!groupId || !eventId || !call) return undefined
    let alive = true
    void call(groupId, [eventId]).then((list) => list.find((a) => a.eventId === eventId) ?? null).catch(() => null)
      .then((value) => { if (alive) setAgenda({ id: eventId, value }) })
    return () => { alive = false }
  }, [groupId, eventId])
  useEffect(() => {
    const call = api().followupOverview
    if (!groupId || !call) return undefined
    let alive = true
    void call(groupId).then((o) => { if (alive) setPoints(o.points ?? []) }).catch(() => undefined)
    return () => { alive = false }
  }, [groupId])
  return { agenda: agenda.id === eventId ? agenda.value : null, points }
}

/** Back's agenda line → the input that saves it again unchanged. */
function inputOf(it: BackAgendaItem): AgendaItemInput | null {
  const base = { label: it.label, durationMin: it.durationMin }
  switch (it.kind) {
    case 'text': return it.label ? { kind: 'text', label: it.label, durationMin: it.durationMin } : null
    case 'point': return it.pointId ? { kind: 'point', pointId: it.pointId, ...base } : null
    case 'note': return it.noteId ? { kind: 'note', noteId: it.noteId, ...base } : null
    case 'resource': return it.resourceId ? { kind: 'resource', resourceId: it.resourceId, watchBefore: it.watchBefore, ...base } : null
    case 'vod': return it.vodSessionId && it.vodAtSec != null ? { kind: 'vod', vodSessionId: it.vodSessionId, vodAtSec: it.vodAtSec, ...base } : null
    default: return null
  }
}

export type AddToAgendaResult = { ok: true; title: string } | { ok: false; reason: 'noSession' | 'unavailable' | 'failed' }

/** « Ajouter à l'ordre du jour » (coach): a text line at the end of the next team session's agenda in the Planning. */
export async function addToNextAgenda(groupId: string, label: string, now = Date.now()): Promise<AddToAgendaResult> {
  const a = api()
  if (!a.followupSessions || !a.followupAgendaGet || !a.followupAgendaSave) return { ok: false, reason: 'unavailable' }
  try {
    const next = (await a.followupSessions(groupId)).find((s) => Date.parse(s.startsAt) > now)
    if (!next) return { ok: false, reason: 'noSession' }
    const current = await a.followupAgendaGet(next.eventId)
    const items = (current?.items ?? []).slice().sort((x, y) => x.position - y.position).map(inputOf).filter((x): x is AgendaItemInput => !!x)
    await a.followupAgendaSave(next.eventId, { visibleToPlayers: current?.visibleToPlayers ?? false, items: [...items, { kind: 'text', label: label.slice(0, 200) }] })
    return { ok: true, title: next.title }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

/** « Review faite » on the selection: the session review set to done (created when the session has none). */
export async function markReviewsDone(sessionIds: string[]): Promise<number> {
  const a = api()
  if (!a.teamSessionReviewGetForScope || !a.teamSessionReviewCreate || !a.teamSessionReviewUpdate) return 0
  let done = 0
  for (const id of sessionIds) {
    try {
      const r = await a.teamSessionReviewGetForScope(id, 'session')
      if (r) await a.teamSessionReviewUpdate(r.id, { status: 'done' })
      else await a.teamSessionReviewCreate(id, null, 'session', 'done')
      done++
    } catch { /* the others go on */ }
  }
  forgetDetails(sessionIds)
  return done
}

export const canMarkReviews = () => !!(api().teamSessionReviewGetForScope && api().teamSessionReviewCreate && api().teamSessionReviewUpdate)

/** Stable list of ids for useDetails (same content → same array). */
export function useIds(ids: string[]): string[] {
  const key = ids.join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key is the content
  return useMemo(() => ids, [key])
}
