// 10/12 (user: « faire un tutoriel guidé sur l'app pour les premières utilisations »): the guided tour.
// It starts by itself on the first launch after sign-in (on the Dashboard, once the groups are known) and can be
// replayed from the Help page. One step per key place: it opens the page and lights its sidebar entry. The popover covers
// nothing (final audit 10/12: on a full Dashboard no free spot exists): it sits in a strip reserved at the bottom of the
// main column, in the layout's flow like the notice dock, so the page above gets shorter instead of being covered.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/store/useUserStore'
import { useCollab } from '@/hooks/useCollab'
type Rect = { left: number; top: number; width: number; height: number }
import { stepTextKey, tourRoleOf, tourSteps, type TourRole, type TourStep } from './tourSteps'
import { autostartBlocked, markTourDone, tourDone, useTourStore } from './tourStore'

const HALO = 4
/** Space around the docked popover: the page's side padding (px-6) and a small gap above and below. */
const DOCK_X = 24, DOCK_TOP = 8, DOCK_BOTTOM = 12

function targetOf(step: TourStep | undefined): HTMLElement | null {
  return step ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null
}

function sameRect(a: Rect | null, b: Rect | null) {
  return !!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height
}

/** Starts the tour by itself once: signed in, never finished nor dismissed for good, on the Dashboard, groups loaded. */
function useAutostart() {
  const user = useUserStore((s) => s.user)
  const { loading } = useCollab()
  const { pathname } = useLocation()
  const open = useTourStore((s) => s.open)
  const autoShown = useTourStore((s) => s.autoShown)
  const start = useTourStore((s) => s.start)
  useEffect(() => {
    if (!user || loading || open || autoShown || pathname !== '/' || autostartBlocked() || tourDone(user.id)) return
    const id = window.setTimeout(() => start(false), 1200)
    return () => window.clearTimeout(id)
  }, [user, loading, open, autoShown, pathname, start])
}

export function GuidedTour() {
  useAutostart()
  const open = useTourStore((s) => s.open)
  return open ? <TourOverlay /> : null
}

function TourOverlay() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const user = useUserStore((s) => s.user)
  const stop = useTourStore((s) => s.stop)
  const { groups } = useCollab()

  // The role and the steps are fixed when the tour opens (a group loading mid-tour does not reshuffle it).
  const [{ role, hasGroup, steps, from }] = useState(() => {
    const r: TourRole = tourRoleOf(groups)
    const g = groups.length > 0
    // Only the steps whose sidebar entry exists (no cloud: no « Rejoins une équipe » entry, for instance).
    return { role: r, hasGroup: g, steps: tourSteps(r, g).filter((s) => targetOf(s)), from: pathname }
  })
  const [index, setIndex] = useState(0)
  const [never, setNever] = useState(false)
  const [rect, setRect] = useState<Rect | null>(null)
  const [popHeight, setPopHeight] = useState(96)
  const [dock, setDock] = useState<Rect | null>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  // The reserved strip goes at the end of the main column (after the notice dock).
  const [main] = useState(() => document.getElementById('main'))
  const step = steps[index]
  const last = index === steps.length - 1

  const close = useCallback((finished: boolean) => {
    if (user && (finished || never)) markTourDone(user.id)
    stop()
    if (!finished) navigate(from)
  }, [user, never, stop, navigate, from])

  // Open the step's page, bring its entry into the sidebar's view.
  useEffect(() => {
    if (!step) { stop(); return }
    navigate(step.route)
    // center: with 'nearest' the entry ended under the logo once the sidebar had scrolled (audit 10/12).
    targetOf(step)?.scrollIntoView({ block: 'center' })
  }, [step, navigate, stop])

  // Follow the target and the window (layout shifts, sidebar badges, window resize).
  useEffect(() => {
    const measure = () => {
      const el = targetOf(step)
      const r = el?.getBoundingClientRect()
      const next = r && r.width > 0 ? { left: r.left, top: r.top, width: r.width, height: r.height } : null
      setRect((prev) => (sameRect(prev, next) ? prev : next))
      const d = dockRef.current?.getBoundingClientRect()
      const nd = d ? { left: d.left, top: d.top, width: d.width, height: d.height } : null
      setDock((prev) => (sameRect(prev, nd) ? prev : nd))
    }
    measure()
    const id = window.setInterval(measure, 250)
    window.addEventListener('resize', measure)
    return () => { window.clearInterval(id); window.removeEventListener('resize', measure) }
  }, [step])

  useLayoutEffect(() => {
    const el = popRef.current
    if (!el) return
    const h = Math.ceil(el.getBoundingClientRect().height)
    setPopHeight((p) => (p === h ? p : h))
    const d = dockRef.current?.getBoundingClientRect()
    const nd = d ? { left: d.left, top: d.top, width: d.width, height: d.height } : null
    setDock((prev) => (sameRect(prev, nd) ? prev : nd))
  }, [index, rect, popHeight])

  useEffect(() => { popRef.current?.focus() }, [index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(false) }
      else if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, steps.length - 1))
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, steps.length])

  const halo = useMemo(() => rect && { left: rect.left - HALO, top: rect.top - HALO, width: rect.width + 2 * HALO, height: rect.height + 2 * HALO }, [rect])


  if (!step) return null
  const textKey = stepTextKey(role, step, hasGroup)

  return <>
    {/* The reserved strip: the page above gets shorter by the popover's height (+ gaps), nothing is covered. */}
    {main && createPortal(<div ref={dockRef} aria-hidden className="shrink-0" style={{ height: popHeight + DOCK_TOP + DOCK_BOTTOM }} />, main)}
    {createPortal(
    // pointer-events auto: a page's own dialog (Radix) sets `pointer-events: none` on <body>; the tour stays usable.
    <div data-tour-root className="fixed inset-0 z-tour" style={{ pointerEvents: 'auto' }}>
      {/* Blocks the app under the tour; the dim comes from the halo's shadow, so the lit entry stays clear. */}
      <div className="absolute inset-0" />
      {halo && (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-md transition-[left,top,width,height] duration-200 ease-out motion-reduce:transition-none"
          style={{ ...halo, boxShadow: '0 0 0 2px var(--accent), 0 0 0 200vmax rgb(0 0 0 / 0.6)' }}
        />
      )}
      <div
        ref={popRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className={cn('absolute flex items-center gap-6 rounded-lg border border-rule-strong bg-surface px-5 py-3 shadow-2xl focus:outline-none', !dock && 'invisible')}
        style={dock ? { left: dock.left + DOCK_X, top: dock.top + DOCK_TOP, width: dock.width - 2 * DOCK_X } : { left: 0, top: 0 }}
      >
        {/* Kept short (one line of title + progress, one of text): the strip takes that much off the page's height. */}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-3">
            <span className="keep-caps shrink-0 text-xs font-semibold tabular-nums text-brand">{t('tour.progress', { n: index + 1, total: steps.length })}</span>
            <div className="flex w-28 shrink-0 gap-1" aria-hidden>
              {steps.map((s, i) => (
                <span key={s.id} className={cn('h-1 flex-1 rounded-full transition-colors', i <= index ? 'bg-brand' : 'bg-rule-strong')} />
              ))}
            </div>
            <h2 id="tour-title" className="min-w-0 truncate font-display text-lg font-bold leading-tight text-ink-hi">
              {index === 0 ? t('tour.welcome') : t(`${textKey}.title`)}
            </h2>
          </div>
          <p id="tour-body" className="max-w-[72ch] text-sm leading-relaxed text-ink">{t(`${textKey}.body`)}</p>
        </div>
        <div className="flex shrink-0 flex-col-reverse items-end gap-2.5 xl:flex-row xl:items-center xl:gap-5">
          {/* Below the buttons on narrow windows, before them from xl. */}
          {/* Audit 10/12 (I-10.12): the app's own switch, not a native checkbox. */}
          <div className="flex items-center gap-2.5">
            <Switch id="tour-never" checked={never} onCheckedChange={setNever} />
            <label htmlFor="tour-never" className="cursor-pointer select-none text-xs text-ink-low">{t('tour.never')}</label>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => close(false)}>{t('tour.skip')}</Button>
            {index > 0 && <Button variant="outline" size="sm" onClick={() => setIndex(index - 1)}>{t('tour.prev')}</Button>}
            <Button size="sm" onClick={() => (last ? close(true) : setIndex(index + 1))}>{last ? t('tour.finish') : t('tour.next')}</Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )}
  </>
}
