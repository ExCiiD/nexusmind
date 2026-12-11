import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { championDisplayName } from '@/lib/championDisplay'
import type { DraftLibrary } from '@/lib/draftLibraryCore'
import { ChampIcon } from './shared'
import { analystErrorText, isMissingTableError } from './analystErrors'

/**
 * Drafter lot 7: the height of the Réponses and Compositions screens where the page scrolls (web). In the app the Coaching
 * tab is a flex column that fills the window: there `flex-1` (basis 0) wins over this height and the screen fills it.
 */
export const LIBRARY_HEIGHT = 'clamp(440px, calc(100vh - 250px), 900px)'

/** The refusal codes of draftLibraryCore / the database, read in an error that crossed IPC. */
export function libraryErrorText(err: unknown, t: TFunction): string {
  const msg = err instanceof Error ? err.message : String(err ?? '')
  const m = /DRAFT_(?:ANSWERS|COMP)_([A-Z_]+)|DRAFT_LIBRARY_([A-Z]+)|\b(FORBIDDEN)\b/.exec(msg)
  if (m) return t(`draftLibrary.errors.${m[1] ?? m[2] ?? m[3]}`, { defaultValue: t('analyst.common.genericError') })
  return analystErrorText(err, t)
}

export type LibraryState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error'; cause: string }
  | { kind: 'ready'; lib: DraftLibrary }

/** The group's library, reloaded when another coach changes it (Realtime, set draftlib) or the window comes back. */
export function useDraftLibrary(groupId: string) {
  const { t } = useTranslation()
  const [state, setState] = useState<LibraryState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const load = useCallback(async (quiet: boolean) => {
    const api = window.api
    if (!api.draftLibraryLoad) { setState({ kind: 'missing' }); return }
    try {
      const lib = await api.draftLibraryLoad(groupId)
      setState({ kind: 'ready', lib })
    } catch (err) {
      if (isMissingTableError(err)) { setState({ kind: 'missing' }); return }
      // A refresh that fails keeps what is shown.
      setState((s) => (quiet && s.kind === 'ready' ? s : { kind: 'error', cause: libraryErrorText(err, t) }))
    }
  }, [groupId, t])
  useEffect(() => { void load(attempt > 0) }, [load, attempt])
  useSharedDataRefresh(['team'], () => load(true), { groupId })
  const update = useCallback((f: (lib: DraftLibrary) => DraftLibrary) => setState((s) => (s.kind === 'ready' ? { kind: 'ready', lib: f(s.lib) } : s)), [])
  return { state, retry: () => setAttempt((n) => n + 1), reload: () => load(true), update }
}

/** A searchable champion grid in a dialog. `exclude` are greyed out (already used). */
export function ChampionPickerDialog({ open, onOpenChange, title, description, exclude = [], onPick }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  exclude?: readonly string[]
  onPick: (championKey: string) => void
}) {
  const { t } = useTranslation()
  const { champions } = useAllChampions()
  const [q, setQ] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) setQ('') }, [open])
  const list = useMemo(() => {
    const n = q.trim().toLowerCase()
    return champions.filter((c) => !n || c.name.toLowerCase().includes(n) || c.key.toLowerCase().includes(n))
  }, [champions, q])
  const blocked = new Set(exclude)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" onOpenAutoFocus={(e) => { e.preventDefault(); inputRef.current?.focus() }}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-low" />
          <Input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('draftLibrary.picker.search')} aria-label={t('draftLibrary.picker.search')} className="pl-8"
            onKeyDown={(e) => { if (e.key === 'Enter' && list.length) { const c = list.find((x) => !blocked.has(x.key)); if (c) { onPick(c.key); onOpenChange(false) } } }} />
        </div>
        <div className="grid max-h-[50vh] grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-1.5 overflow-y-auto pr-1">
          {list.map((c) => {
            const used = blocked.has(c.key)
            return (
              <button key={c.key} type="button" disabled={used} onClick={() => { onPick(c.key); onOpenChange(false) }}
                className="flex flex-col items-center gap-1 rounded-md p-1 text-[11px] text-ink hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:cursor-not-allowed disabled:opacity-35">
                <ChampIcon championKey={c.key} size={44} />
                <span className="w-full truncate text-center">{c.name}</span>
              </button>
            )
          })}
          {list.length === 0 && <p className="col-span-full py-6 text-center text-sm text-ink-low">{t('draftLibrary.picker.none')}</p>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Tones of the library's columns (maquette 13e): threats rose, answers teal, synergies violet, compositions orange. */
export const TONES = {
  threat: { text: 'text-series-rose', border: 'border-series-rose', soft: 'bg-series-rose/10', top: 'before:bg-series-rose' },
  answer: { text: 'text-series-teal', border: 'border-series-teal', soft: 'bg-series-teal/10', top: 'before:bg-series-teal' },
  synergy: { text: 'text-series-violet', border: 'border-series-violet', soft: 'bg-series-violet/10', top: 'before:bg-series-violet' },
  comp: { text: 'text-series-orange', border: 'border-series-orange', soft: 'bg-series-orange/10', top: 'before:bg-series-orange' },
} as const
export type Tone = keyof typeof TONES

/** One column of the library: a coloured top edge, a lettered head with a count, a list that scrolls, a footer. */
export function LibraryColumn({ tone, letter, title, subtitle, count, children, footer, label }: {
  tone: Tone
  letter: string
  title: string
  subtitle: string
  count?: number
  children: ReactNode
  footer?: ReactNode
  label: string
}) {
  const c = TONES[tone]
  return (
    <section aria-label={label} className={cn('relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-hextech-border-dim bg-hextech-dark',
      'before:absolute before:inset-x-0 before:top-0 before:h-0.5', c.top)}>
      <header className="flex shrink-0 items-center gap-3 border-b border-hextech-border-dim px-3 py-2.5">
        <span aria-hidden className={cn('grid h-7 w-7 shrink-0 place-items-center rounded font-display text-sm font-bold', c.soft, c.text)}>{letter}</span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-base font-bold uppercase tracking-wide text-ink-hi">{title}</h3>
          <p className="truncate text-xs text-ink-low">{subtitle}</p>
        </div>
        {count !== undefined && <span className={cn('font-display text-2xl font-bold tabular-nums', c.text)}>{count}</span>}
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto p-2">{children}</div>
      {footer && <div className="shrink-0 border-t border-hextech-border-dim px-3 py-2">{footer}</div>}
    </section>
  )
}

/** A row of champion suggestions (computed, never stored): a click adds one (staff), players only see them. */
export function SuggestionStrip({ title, hint, champions, onPick, canEdit }: {
  title: string
  hint: string
  champions: string[]
  onPick: (c: string) => void
  canEdit: boolean
}) {
  const { t } = useTranslation()
  return (
    <div>
      <p className="mb-1.5 flex items-baseline gap-2 text-[11px]">
        <span className="font-semibold uppercase tracking-wider text-ink">{title}</span>
        <span className="truncate text-ink-low">{hint}</span>
      </p>
      {champions.length === 0
        ? <p className="text-xs text-ink-low">{t('draftLibrary.suggest.none')}</p>
        : (
          <ul className="grid grid-cols-5 gap-1.5 [@media(max-height:860px)]:[&>li:nth-child(n+6)]:hidden">
            {champions.slice(0, 10).map((c) => (
              <li key={c}>
                <button type="button" disabled={!canEdit} onClick={() => onPick(c)} title={canEdit ? t('draftLibrary.suggest.add', { name: championDisplayName(c) }) : championDisplayName(c)}
                  className={cn('group flex w-full flex-col items-center gap-0.5 rounded p-0.5 text-[10px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', canEdit && 'hover:bg-raised')}>
                  <span className="relative">
                    <ChampIcon championKey={c} size={36} />
                    {canEdit && <span aria-hidden className={cn('absolute -left-1 -top-1 grid h-3.5 w-3.5 place-items-center rounded-sm text-[10px] font-bold leading-none text-hextech-black', 'bg-hextech-gold')}>+</span>}
                  </span>
                  <span className="w-full truncate text-center">{championDisplayName(c)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
