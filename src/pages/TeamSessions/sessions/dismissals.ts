/**
 * « Ce n'est pas un moment à revoir » (DECISIONS 05/12): what the À revoir tab needs to remove a moment the engine got
 * wrong. Pure helpers (rule of a moment, who may remove it, masking) and the hook that reads and writes the group's
 * removals through window.api (reviewDismissedKeys / reviewDismissMoment / reviewDismissUndo, src/lib/reviewDismissalsCore.ts).
 * The rights mirror public.dismiss_team_review_moment (migration 20261205235000): the server checks them again.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { OBJECTIVE_RULES_SPEC } from '@/lib/microReview/objectiveRules'
import { PLAYERS_BLOCK_VERSION, TEAM_TIMELINE_VERSION } from '@/lib/teamTimelineCore'
import { CONVERSION_WINDOW_MS } from '@/lib/teamCollectiveStatsCore'
import { dismissedKeyOf, type DismissInput, type DismissResult, type DismissedKey } from '@/lib/reviewDismissalsCore'
import type { SessionsReview } from '@/lib/sessionsReviewCore'
import type { Moment } from './sessionsView'

/** The engine rule behind a moment, its tag (the reading that made it a moment) and the version of what computed it. */
export function ruleOfMoment(m: Moment): Pick<DismissInput, 'rule' | 'ruleTag' | 'ruleVersion'> {
  switch (m.kind) {
    case 'isolated':
    case 'early':
      return { rule: `death.${m.kind}`, ruleTag: m.death?.reason ?? null, ruleVersion: `players.v${PLAYERS_BLOCK_VERSION}` }
    case 'teamfight':
    case 'skirmish':
      return { rule: `lostFight.${m.kind}`, ruleTag: m.lost?.lostBy ?? null, ruleVersion: `teamTimeline.v${TEAM_TIMELINE_VERSION}` }
    case 'fight':
      return { rule: 'fight.noConversion', ruleTag: null, ruleVersion: `conversion.${CONVERSION_WINDOW_MS / 1000}s` }
    case 'objective':
      return {
        rule: 'objective.setupLost',
        ruleTag: m.objective ? `${m.objective.kind}:${m.objective.verdict ?? 'none'}` : null,
        ruleVersion: `objectiveRules.v${OBJECTIVE_RULES_SPEC.version}`,
      }
  }
}

export function dismissInputOf(m: Moment, reason: string | null): DismissInput {
  return { gameId: m.gameId, momentKey: m.id, kind: m.kind, ...ruleOfMoment(m), atSec: m.atSec, subject: m.memberId, reason }
}

export interface DismissViewer {
  me: string | null
  /** owner, coach (head or assistant), analyst: private.is_group_staff. */
  isStaff: boolean
  /** The game ids I played (from the review's player games). */
  played: ReadonlySet<string>
}

/** The games each member played, from the review (`ReviewPlayer.games`). */
export function playedGamesOf(review: SessionsReview | null, me: string | null): Set<string> {
  const p = me ? review?.players.find((x) => x.memberId === me) : null
  return new Set((p?.games ?? []).map((g) => g.gameId))
}

/**
 * The staff: any moment. A player of the game: the team's moments of that game and their own deaths, never another
 * player's (nor a guest's) death.
 */
export function canDismissMoment(m: Moment, v: DismissViewer): boolean {
  if (v.isStaff) return true
  if (!v.me || !v.played.has(m.gameId)) return false
  return m.memberId == null || m.memberId === v.me
}

/** Cyber D2: the removed moments (with their removal's id), for the staff's « Retirés » view and « Remettre ». */
export function removedMoments(list: readonly Moment[], keys: readonly DismissedKey[]): Array<{ moment: Moment; id: string }> {
  const idOf = new Map(keys.map((k) => [dismissedKeyOf(k.gameId, k.momentKey), k.id] as const))
  const out: Array<{ moment: Moment; id: string }> = []
  for (const m of list) {
    const id = idOf.get(dismissedKeyOf(m.gameId, m.id))
    if (id) out.push({ moment: m, id })
  }
  return out
}

/** The moments still to rewatch: the removed ones are gone for the whole group. */
export function hideDismissed(list: readonly Moment[], removed: ReadonlySet<string>): Moment[] {
  if (removed.size === 0) return [...list]
  return list.filter((m) => !removed.has(dismissedKeyOf(m.gameId, m.id)))
}

type Api = {
  reviewDismissedKeys?: (groupId: string) => Promise<DismissedKey[]>
  reviewDismissMoment?: (input: DismissInput) => Promise<DismissResult>
  reviewDismissUndo?: (id: string) => Promise<boolean>
  reviewDismissRestore?: (id: string) => Promise<boolean>
}
const api = () => (typeof window !== 'undefined' ? (window.api as unknown as Api) : {})

export type DismissOutcome = { ok: true; id: string; undoable: boolean } | { ok: false; reason: 'forbidden' | 'unavailable' | 'tooMany' | 'failed' }

/**
 * The group's removed moments, read once per group (and after each change), plus remove / undo. A removal hides the
 * moment at once; a failure shows it again.
 */
export function useDismissals(groupId: string | null) {
  const [keys, setKeys] = useState<DismissedKey[]>([])
  const [pending, setPending] = useState<Set<string>>(new Set())
  const available = !!api().reviewDismissMoment && !!api().reviewDismissedKeys
  const reload = useCallback(async () => {
    const call = api().reviewDismissedKeys
    if (!groupId || !call) { setKeys([]); return }
    try { setKeys(await call(groupId)) } catch { /* table not there yet, or offline: nothing hidden */ }
  }, [groupId])
  useEffect(() => { void reload() }, [reload])

  const removed = useMemo(() => {
    const s = new Set(keys.map((k) => dismissedKeyOf(k.gameId, k.momentKey)))
    for (const p of pending) s.add(p)
    return s
  }, [keys, pending])

  const dismiss = useCallback(async (m: Moment, reason: string | null): Promise<DismissOutcome> => {
    const call = api().reviewDismissMoment
    if (!call) return { ok: false, reason: 'unavailable' }
    const key = dismissedKeyOf(m.gameId, m.id)
    setPending((s) => new Set(s).add(key))
    try {
      const r = await call(dismissInputOf(m, reason))
      setKeys((list) => [...list.filter((k) => k.id !== r.id), { id: r.id, gameId: m.gameId, momentKey: m.id, mine: r.status === 'dismissed' }])
      return { ok: true, id: r.id, undoable: r.status === 'dismissed' }
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      return { ok: false, reason: /FORBIDDEN/.test(msg) ? 'forbidden' : /NOT_AVAILABLE/.test(msg) ? 'unavailable' : /TOO_MANY/.test(msg) ? 'tooMany' : 'failed' }
    } finally {
      setPending((s) => { const n = new Set(s); n.delete(key); return n })
    }
  }, [])

  const undo = useCallback(async (id: string): Promise<boolean> => {
    const call = api().reviewDismissUndo
    if (!call) return false
    try {
      const ok = await call(id)
      if (ok) setKeys((list) => list.filter((k) => k.id !== id))
      return ok
    } catch { return false }
  }, [])

  // Cyber D2: the staff puts a removed moment back (the server keeps the row, marked restored).
  const restore = useCallback(async (id: string): Promise<boolean> => {
    const call = api().reviewDismissRestore
    if (!call) return false
    try {
      const ok = await call(id)
      if (ok) setKeys((list) => list.filter((k) => k.id !== id))
      return ok
    } catch { return false }
  }, [])

  return { available, keys, removed, dismiss, undo, restore, reload }
}
