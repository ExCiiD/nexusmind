// State of the in-room help for the holder (Drafter lot 8): the retained preparation, the manual plan, the bubbles the
// holder dismissed, the « +N aides » rotation and « Masquer l'aide ». Everything stays in this browser: the only thing that
// ever goes to the server is a click on a champion, as a normal `hover` (spec 4.1, point 4).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { activePlan, computeHelp, matchPreps, retainedPrep, viewOfSnapshot } from './draftHelpCore'
import type { HelpResult, ManualPlan, Prep, Scenario } from './draftHelpCore'
import { switchTarget } from './draftHelpCore'
import { useHelpData } from './helpData'
import type { Snapshot } from './client'
import type { ClientMessage } from './client'

const HIDE_KEY = 'ascend-draft-help-hidden'
const prepKey = (seriesId: string) => `ascend-draft-prep:${seriesId}`

const store = {
  get: (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private mode */ } },
}

export interface HelpApi {
  result: HelpResult
  hidden: boolean
  toggleHidden: () => void
  /** « × »: hides one bubble for the rest of the game */
  dismiss: (id: string) => void
  /** « +N aides » */
  rotate: () => void
  /** preparations at the best matching level, and the retained one */
  candidates: Prep[]
  prep: Prep | null
  choosePrep: (id: string) => void
  /** the plan in force, and a manual switch (local) */
  plan: Scenario | null
  choosePlan: (id: string) => void
  /** can a click on a champion of a bubble be sent as a hover right now */
  canHover: boolean
  hover: (champion: string) => void
  /** something to help with at all (a preparation or a composition): otherwise the menu stays out of the way */
  hasData: boolean
}

export const HelpContext = createContext<HelpApi | null>(null)
export const useHelpCtx = (): HelpApi | null => useContext(HelpContext)

const EMPTY: HelpResult = { shown: [], pending: 0, highlights: new Map(), plan: null }

/** `null` for everybody but the holder of team A: the others never compute nor read any help. */
export function useHelp(snap: Snapshot | null, seriesId: string, send: (m: ClientMessage) => boolean): HelpApi | null {
  const holder = snap?.tonRole === 'holderA'
  const data = useHelpData(seriesId, holder, snap?.options.teamBName ?? '')
  const [hidden, setHidden] = useState(() => store.get(HIDE_KEY) === '1')
  const [dismissed, setDismissed] = useState<{ game: number; ids: Set<string> }>({ game: 0, ids: new Set() })
  const [rot, setRot] = useState<{ key: string; n: number }>({ key: '', n: 0 })
  const [prepChoice, setPrepChoice] = useState<string | null>(() => store.get(prepKey(seriesId)))
  const [manual, setManual] = useState<ManualPlan | null>(null)

  const toggleHidden = useCallback(() => setHidden((h) => { store.set(HIDE_KEY, h ? '0' : '1'); return !h }), [])

  // « Masquer l'aide » keyboard shortcut: H, outside the fields.
  useEffect(() => {
    if (!holder) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      toggleHidden()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [holder, toggleHidden])

  // The local choice of a preparation belongs to the holder of this browser: after a transmission the new holder starts
  // again from the default one (spec 6.8).
  useEffect(() => {
    if (snap && !holder) { store.set(prepKey(seriesId), null); setPrepChoice(null); setManual(null) }
  }, [snap, holder, seriesId])

  const view = useMemo(() => (snap && holder ? viewOfSnapshot(snap) : null), [snap, holder])
  const candidates = useMemo(() => matchPreps(data.preps, data.link), [data.preps, data.link])
  const prep = useMemo(() => retainedPrep(candidates, prepChoice), [candidates, prepChoice])
  const opponentKeys = useMemo(() => [data.link.eventOpponentKey, data.link.teamBKey, prep?.opponentKey ?? null].filter((k): k is string => !!k), [data.link, prep])

  const game = snap?.game ?? 0
  const step = snap?.step ?? 0
  const rotation = rot.key === `${game}:${step}` ? rot.n : 0
  const dismissedNow = dismissed.game === game ? dismissed.ids : new Set<string>()
  const rotate = useCallback(() => setRot((r) => ({ key: `${game}:${step}`, n: (r.key === `${game}:${step}` ? r.n : 0) + 1 })), [game, step])
  const dismiss = useCallback((id: string) => setDismissed((d) => ({ game, ids: new Set([...(d.game === game ? d.ids : []), id]) })), [game])

  const result = useMemo<HelpResult>(() => {
    if (!view) return EMPTY
    return computeHelp({ view, prep, answers: data.answers, comps: data.comps, opponentKeys, manualPlan: manual, dismissed: dismissedNow, rotation, hidden })
    // `dismissedNow` is rebuilt at each render but only changes with `dismissed`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, prep, data.answers, data.comps, opponentKeys, manual, dismissed, rotation, hidden, game])

  const plan = useMemo(() => (view && prep ? activePlan(prep, view, manual) : null), [view, prep, manual])
  const choosePlan = useCallback((id: string) => {
    if (!view || !prep) return
    setManual({ game: view.game, scenarioId: id, switched: switchTarget(prep, view).fired })
  }, [view, prep])
  const choosePrep = useCallback((id: string) => { setPrepChoice(id); setManual(null); store.set(prepKey(seriesId), id) }, [seriesId])

  const canHover = !!snap && snap.allowed.includes('hover') && !snap.paused
  const hover = useCallback((champion: string) => { if (canHover) send({ type: 'hover', champion }) }, [canHover, send])

  // the answers library alone shows nothing (a reply needs a threat of a preparation, a composition or a plan)
  const hasData = data.preps.length > 0 || data.comps.length > 0
  return useMemo(() => (holder ? { result, hidden, toggleHidden, dismiss, rotate, candidates, prep, choosePrep, plan, choosePlan, canHover, hover, hasData } : null),
    [holder, result, hidden, toggleHidden, dismiss, rotate, candidates, prep, choosePrep, plan, choosePlan, canHover, hover, hasData])
}
