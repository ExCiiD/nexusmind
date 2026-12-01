import { useCallback, type ComponentType, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCollab } from '@/hooks/useCollab'
import { GroupSwitcher } from '@/components/Coaching/GroupSwitcher'
import { resolveActiveGroup, useActiveGroupStore } from '@/store/useActiveGroupStore'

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
      <div className="flex min-w-0 items-baseline gap-3">
        <h1 className="t-section shrink-0 md:t-page">{title}</h1>
        <p className="hidden truncate text-sm text-ink-low md:block" title={subtitle}>{subtitle}</p>
      </div>
      {available && groups.length > 0 && <GroupSwitcher groups={groups} active={group} />}
    </div>
  )
}

export interface SectionTab<T extends string> {
  id: T
  label: string
  icon: ComponentType<{ className?: string }>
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
  return (
    <div className="-mx-4 flex overflow-x-auto border-b border-rule px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden" role="tablist" data-testid="section-tabs">
      {tabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          id={`section-tab-${id}`}
          type="button"
          role="tab"
          aria-selected={active === id}
          tabIndex={active === id ? 0 : -1}
          onClick={() => onChange(id)}
          onKeyDown={onKey}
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
        </button>
      ))}
    </div>
  )
}

/** Shown by the section's pages when the user has no group yet: groups are created and joined in Management. */
export function NoGroupNotice({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="rounded-lg border border-rule bg-surface/40 p-6 text-center">
      <Users className="mx-auto mb-2 h-6 w-6 text-brand" />
      <p className="text-sm text-ink">{children ?? t('teamSection.noGroup')}</p>
      <Link to="/management?tab=groups" className="mt-3 inline-block text-sm font-medium text-brand hover:text-ink-hi">
        {t('teamSection.goToGroups')}
      </Link>
    </div>
  )
}
