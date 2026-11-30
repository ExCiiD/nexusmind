import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTryouts } from '@/lib/groupQueries'
import { STATS_SELECTION_THRESHOLD, normalizeSelection, resolveStatsSelection } from '@/lib/tryoutsLogic'
import type { RosterEntry, StatsSelection } from '@/lib/trials'

/** What the team stats table needs from the roster: the selection to apply (null while it loads or with 5 players or fewer: show everyone). */
export function useStatsSelection(groupId: string | null | undefined) {
  const q = useCachedResource<{ roster: RosterEntry[]; saved: string[] | null }>(groupId ? groupKey(groupId, 'statsSelection') : null, async () => {
    const [roster, saved] = await Promise.all([window.api.rosterList(groupId!), window.api.statsSelectionGet(groupId!).catch(() => null)])
    return { roster, saved }
  })
  const roster = q.data?.roster ?? null
  const selection: StatsSelection | null = useMemo(() => (q.data ? resolveStatsSelection(q.data.roster, q.data.saved) : null), [q.data])
  const save = useCallback(async (keys: string[] | null) => {
    if (!groupId) return
    const next = normalizeSelection(keys)
    q.set((cur) => ({ roster: cur?.roster ?? [], saved: next }))
    try { await window.api.statsSelectionSet(groupId, next) } catch { invalidateGroupTryouts(groupId); void q.load() }
  }, [groupId, q])
  return { roster, selection, save }
}

/** « Joueurs affichés : 5 sur 9 » (tryouts-5): only above 5 players; the choice follows me on every device. */
export function StatsPlayerPicker({ roster, selection, onChange }: {
  roster: RosterEntry[]
  selection: StatsSelection
  onChange: (keys: string[] | null) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const withKey = roster.filter((r) => !!r.key)
  if (withKey.length <= STATS_SELECTION_THRESHOLD) return null
  const picked = new Set(selection.keys)
  const toggle = (key: string) => {
    const next = new Set(picked)
    if (next.has(key)) next.delete(key); else next.add(key)
    // Never an empty choice: it would mean « back to the default ».
    if (next.size > 0) onChange([...next])
  }
  const sections: Array<{ id: string; entries: RosterEntry[] }> = [
    { id: 'starters', entries: withKey.filter((r) => r.lineup === 'starter') },
    { id: 'subs', entries: withKey.filter((r) => r.lineup === 'sub') },
    { id: 'guests', entries: withKey.filter((r) => !r.lineup && r.kind === 'guest') },
    { id: 'others', entries: withKey.filter((r) => !r.lineup && r.kind === 'member') },
  ].filter((s) => s.entries.length > 0)

  return (
    <div ref={root} className="relative flex items-center gap-3">
      <span className="text-xs text-ink-low">{t(`statsPicker.source.${selection.source}`)}</span>
      <button ref={trigger} type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-md border border-brand/60 bg-surface px-3 py-1.5 text-sm font-semibold text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        {t('statsPicker.shown', { shown: selection.keys.length, total: withKey.length })}<ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      {open && (
        <div role="group" aria-label={t('statsPicker.label')} className="absolute right-0 top-full z-30 mt-1 w-80 rounded-lg border border-rule-strong bg-surface p-3 shadow-2xl">
          {sections.map((s) => (
            <div key={s.id} className="mb-2">
              <div className="px-1 pb-1 text-[11px] text-ink-low">{t(`statsPicker.section.${s.id}`)}</div>
              {s.entries.map((r) => (
                <label key={r.key!} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-raised">
                  <input type="checkbox" className="sr-only peer" checked={picked.has(r.key!)} disabled={picked.size === 1 && picked.has(r.key!)} title={picked.size === 1 && picked.has(r.key!) ? t('statsPicker.atLeastOne') : undefined} onChange={() => toggle(r.key!)} />
                  <span aria-hidden className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded border peer-focus-visible:ring-2 peer-focus-visible:ring-link', picked.has(r.key!) ? 'border-brand bg-brand' : 'border-white/30 bg-black/40')}>{picked.has(r.key!) && <Check className="h-3 w-3 text-black" />}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink-hi">{r.displayName}</span>
                  {r.kind === 'guest' && <span className="shrink-0 rounded border border-rule px-1.5 text-[10px] text-ink-low">{t('tryouts.guestBadge')}</span>}
                  {r.lane && <span className="shrink-0 text-xs text-ink-low">{t(`tryouts.roles.${r.lane}`)}</span>}
                </label>
              ))}
            </div>
          ))}
          <div className="border-t border-rule pt-2">
            <button type="button" className="text-xs font-semibold text-brand hover:text-ink-hi" onClick={() => onChange(null)}>{t('statsPicker.reset')}</button>
            <p className="mt-1 text-[11px] text-ink-low">{t('statsPicker.follows')}</p>
          </div>
        </div>
      )}
    </div>
  )
}
