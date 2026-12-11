import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCollab } from '@/hooks/useCollab'
import { GroupSwitcher } from '@/components/Coaching/GroupSwitcher'
import { resolveActiveGroup, useActiveGroupStore } from '@/store/useActiveGroupStore'
import { LineArt } from '@/components/art/LineArt'

/**
 * Shared frame of the "Équipe & staff" section: Management, Espace d'équipe,
 * Coaching and Stats collectives. One group drives the whole section — the one
 * picked in any of their headers (useActiveGroupStore, remembered on this
 * device) — and every page shows the same header and the same switcher.
 */
export function useTeamSection() {
  const collab = useCollab()
  const storedGroupId = useActiveGroupStore((s) => s.groupId)
  const group = resolveActiveGroup(collab.groups, storedGroupId)
  return { ...collab, group }
}

export function TeamSectionHeader({ title, subtitle, section }: {
  title: string
  subtitle: string
  section: ReturnType<typeof useTeamSection>
}) {
  const { available, groups, group } = section
  // Refonte v2 (lot 4, A-5 / S-4): the title then the group on a phone, side by side from 768 px; the switcher
  // never leaves the screen (full width on a phone).
  return (
    // Layout audit 02/12: one line of 40 px (title, context as secondary text on the same line, the group on the right).
    <div className="flex flex-col gap-3 md:min-h-10 md:flex-row md:items-center md:justify-between" data-testid="team-section-header">
      <div className="flex min-w-0 items-center gap-3 md:flex-1">
        <h1 className="t-section shrink-0 md:t-page">{title}</h1>
        {/* Audit beta2 (10/12): the subtitle wraps on 2 lines instead of an ellipsis (it was cut at 1024),
            centred on the title so 2 lines (32 px) stay inside the 40 px header. */}
        <p className="hidden text-sm leading-4 text-ink-low md:line-clamp-2" title={subtitle}>{subtitle}</p>
      </div>
      {/* 06/12: the switcher keeps its width; the subtitle truncates first (it stuck out by 90 px at 1024). */}
      {available && groups.length > 0 && <div className="md:shrink-0"><GroupSwitcher groups={groups} active={group} /></div>}
    </div>
  )
}

/** 05/12: a tab that has something new (a dot, or a small count); « alert » tints it red. Its title says what. */
export interface TabSignal { tone: 'info' | 'alert'; count?: number; title: string }

export interface SectionTab<T extends string> {
  id: T
  label: string
  icon: ComponentType<{ className?: string }>
  signal?: TabSignal
}

/**
 * The page's tab, kept in the URL (`?tab=`) so links and notifications can
 * open a given tab. An unknown or hidden tab (e.g. a staff tab for a player)
 * shows `fallback` instead.
 */
export function useTabParam<T extends string>(visible: readonly T[], fallback: T): [T, (tab: T) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab') as T | null
  const tab = raw && visible.includes(raw) ? raw : fallback
  const setTab = useCallback((next: T) => {
    setParams((p) => {
      const n = new URLSearchParams(p)
      n.set('tab', next)
      return n
    }, { replace: true })
  }, [setParams])
  return [tab, setTab]
}

export function SectionTabs<T extends string>({ tabs, active, onChange }: {
  tabs: SectionTab<T>[]
  active: T
  onChange: (tab: T) => void
}) {
  const ids = tabs.map((x) => x.id)
  // Refonte v2 (V6, lot 4): text tabs with a 2 px accent line; on a phone they scroll sideways (no scrollbar), each a
  // 40 px target, the active one brought into view; ← → move between them.
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const i = ids.indexOf(active)
    const next = e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length] : null
    if (!next) return
    e.preventDefault()
    onChange(next)
    requestAnimationFrame(() => document.getElementById(`section-tab-${next}`)?.focus())
  }
  // 07/12 audit (Coaching at 1024: 7 tabs, « Rapport hebdo » hidden with no cue): when the row overflows, a faded edge
  // and an arrow on the hidden side; the arrow scrolls by most of the visible width.
  const rowRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = rowRef.current
    if (!el) return undefined
    const measure = () => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setEdges((cur) => (cur.left === left && cur.right === right ? cur : { left, right }))
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', measure); ro.disconnect() }
  }, [tabs.length])
  const scrollBy = (dir: 1 | -1) => {
    const el = rowRef.current
    if (el) el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: 'smooth' })
  }
  const arrow = (dir: 1 | -1) => (
    <div className={cn('pointer-events-none absolute bottom-px top-0 flex items-center', dir === 1 ? 'right-0 justify-end bg-gradient-to-l pl-8' : 'left-0 justify-start bg-gradient-to-r pr-8', 'from-ground from-40% to-transparent')}>
      <button type="button" tabIndex={-1} aria-hidden onClick={() => scrollBy(dir)} data-testid={dir === 1 ? 'section-tabs-more-right' : 'section-tabs-more-left'}
        className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-md border border-rule bg-surface text-ink hover:border-rule-strong hover:text-ink-hi">
        {dir === 1 ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>
    </div>
  )
  return (
    <div className="relative">
    <div ref={rowRef} className="-mx-4 flex overflow-x-auto border-b border-rule px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden" role="tablist" data-testid="section-tabs">
      {tabs.map(({ id, label, icon: Icon, signal }) => (
        <button
          key={id}
          id={`section-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={active === id}
          tabIndex={active === id ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={onKey}
          data-signal={signal?.tone}
          title={signal?.title}
          ref={(el) => { if (el && active === id) el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }}
          className={cn(
            '-mb-px flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm transition-colors duration-1 md:px-4',
            active === id
              ? 'border-brand font-semibold text-ink-hi'
              : 'border-transparent font-medium text-ink hover:text-ink-hi',
          )}
        >
          <Icon className="hidden h-4 w-4 md:block" aria-hidden />
          {label}
          {signal && (signal.count
            ? <span className={cn('rounded-full px-1.5 text-[10px] font-bold leading-4 tabular-nums', signal.tone === 'alert' ? 'bg-grave/20 text-grave' : 'bg-brand/20 text-brand')} data-testid={`tab-signal-${id}`}>{signal.count}<span className="sr-only"> · {signal.title}</span></span>
            : <span className={cn('h-1.5 w-1.5 rounded-full', signal.tone === 'alert' ? 'bg-grave' : 'bg-brand')} data-testid={`tab-signal-${id}`}><span className="sr-only">{signal.title}</span></span>)}
        </button>
      ))}
    </div>
    {edges.left && arrow(-1)}
    {edges.right && arrow(1)}
    </div>
  )
}

/** Shown by the section's pages when the user has no group yet: groups are created and joined in Management. */
export function NoGroupNotice({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col items-center rounded-lg border border-rule bg-surface/40 p-6 text-center">
      <LineArt id="empty-team" size={112} className="mb-3" />
      <p className="text-sm text-ink">{children ?? t('teamSection.noGroup')}</p>
      <Link to="/management?tab=groups" className="mt-3 inline-block text-sm font-medium text-brand hover:text-ink-hi">
        {t('teamSection.goToGroups')}
      </Link>
    </div>
  )
}
