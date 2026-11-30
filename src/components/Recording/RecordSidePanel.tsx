import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMs } from '@/lib/mediaCore'

export type SideTab = 'notes' | 'mistakes' | 'bookmarks'

/** One annotated line: time, glyph, fact, and its sub-line (« Critique · toi »). */
export interface SideRow {
  id: string
  /** Video seconds (the bar's clock). */
  time: number
  glyph: ReactNode
  title: string
  sub?: string
  tip?: string
  onSeek: () => void
  onDelete?: () => void
  /** Notes of the Review: the text turns into a field on click. */
  onEdit?: (text: string) => void
}

const TAB_KEY = 'nm.player.sideTab'
const SIDE_TABS: SideTab[] = ['notes', 'mistakes', 'bookmarks']

/** ← → (and Début / Fin) on a tablist: select the neighbour tab and move the focus to it (R-2, 29/11). */
export function tabArrows<T extends string>(ids: readonly T[], current: T, select: (id: T) => void, idPrefix: string) {
  return (e: KeyboardEvent<HTMLElement>) => {
    const i = ids.indexOf(current)
    const next = e.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : e.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length]
      : e.key === 'Home' ? ids[0] : e.key === 'End' ? ids[ids.length - 1] : null
    if (!next) return
    e.preventDefault(); e.stopPropagation()
    select(next)
    document.getElementById(idPrefix + next)?.focus()
  }
}
function readTab(): SideTab {
  try {
    const v = localStorage.getItem(TAB_KEY)
    if (v === 'notes' || v === 'mistakes' || v === 'bookmarks') return v
  } catch { /* per-device convenience */ }
  return 'mistakes'
}

/**
 * The record player's side panel, direction A (29/11, record-player-1-lecture.png): tabs Notes · Erreurs · Repères
 * with their counts, each a list of annotated lines (time, glyph, fact, « Mineure · auto »). A click on a line seeks;
 * the × on hover deletes; a note's text is edited in place. While the detected mistakes are on their way
 * (« replay instantané »), the Erreurs tab says so over empty lines. The chosen tab is kept per device.
 */
export function RecordSidePanel({ side, rows, counts, mistakesPending, dialog, onHide }: {
  side: 'left' | 'right'
  rows: Record<SideTab, SideRow[]>
  counts: Record<SideTab, number | null>
  mistakesPending?: boolean
  /** The open pop-over's tab: the panel shows it while it is open (E → Erreurs, B → Repères, N → Notes). */
  dialog?: SideTab | null
  onHide: () => void
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<SideTab>(readTab)
  const tab = dialog ?? picked
  const pick = (next: SideTab) => {
    setPicked(next)
    try { localStorage.setItem(TAB_KEY, next) } catch { /* per-device convenience */ }
  }
  const labels: Record<SideTab, string> = { notes: t('record.player.notes'), mistakes: t('record.player.mistakesLabel'), bookmarks: t('record.player.marks') }
  const empty: Record<SideTab, string> = { notes: t('recordPlayer.emptyNotes'), mistakes: t('recordPlayer.emptyMistakes'), bookmarks: t('recordPlayer.emptyMarks') }
  const list = rows[tab]

  return (
    <aside className={cn('absolute inset-0 flex flex-col overflow-hidden rounded-md border border-rule bg-surface', side === 'left' && 'order-first')}
      data-testid="record-side-panel" aria-label={t('recordPlayer.tabs.label')}>
      {/* R-2 (29/11): only the tabs are in the tablist; ← → move between them, one Tab stop. */}
      <div className="flex items-stretch border-b border-rule px-2">
      <div className="flex flex-1 items-stretch" role="tablist" aria-label={t('recordPlayer.tabs.label')}>
        {SIDE_TABS.map((id) => (
          <button key={id} id={`side-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="side-tabpanel" tabIndex={tab === id ? 0 : -1}
            onClick={() => pick(id)} onMouseDown={(e) => e.preventDefault()} onKeyDown={tabArrows(SIDE_TABS, tab, pick, 'side-tab-')} data-testid={`side-tab-${id}`}
            className={cn('-mb-px flex-1 whitespace-nowrap border-b-2 px-1 pb-2.5 pt-3 text-[13px] transition-colors',
              tab === id ? 'border-brand font-semibold text-ink-hi' : 'border-transparent text-ink hover:text-ink-hi')}>
            {labels[id]} <span className="tabular-nums">{counts[id] ?? t('recordPlayer.pending')}</span>
          </button>
        ))}
      </div>
        <button type="button" onClick={onHide} title={t('recordPlayer.bar.hidePanel')} aria-label={t('recordPlayer.bar.hidePanel')}
          className="my-auto ml-1 flex h-6 w-6 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1.5" role="tabpanel" id="side-tabpanel" aria-labelledby={`side-tab-${tab}`} tabIndex={0}>
        {tab === 'mistakes' && mistakesPending && (
          <div className="px-4 pb-2 pt-2.5" data-testid="side-mistakes-pending">
            <p className="text-[13px] font-semibold text-ink-hi">{t('recordPlayer.detectingTitle')}</p>
            <p className="mt-1 text-[12px] leading-[18px] text-ink">{t('recordPlayer.detectingDesc')}</p>
          </div>
        )}
        {list.map((r) => <Row key={r.id} r={r} />)}
        {tab === 'mistakes' && mistakesPending && [0, 1, 2, 3].map((i) => (
          <div key={`sk${i}`} aria-hidden className="flex items-start gap-3 px-4 py-3">
            <span className="h-2 w-8 rounded-sm bg-raised" />
            <span className="h-2 w-4 rounded-sm bg-raised" />
            <span className="flex-1 space-y-2"><span className="block h-2 rounded-sm bg-raised" /><span className="block h-2 w-1/2 rounded-sm bg-raised" /></span>
          </div>
        ))}
        {list.length === 0 && !(tab === 'mistakes' && mistakesPending) && (
          <p className="px-4 py-3 text-[12px] text-ink-low">{empty[tab]}</p>
        )}
      </div>
    </aside>
  )
}

function Row({ r }: { r: SideRow }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<string | null>(null)
  const time = formatMs(r.time * 1000)
  return (
    <div className="group relative mx-1.5 flex items-start gap-3 rounded-md px-2.5 py-2 hover:bg-raised" title={r.tip}>
      <button type="button" onClick={r.onSeek} aria-label={t('recordPlayer.rowSeek', { time })}
        className="w-10 shrink-0 pt-px text-left text-[13px] tabular-nums text-ink hover:text-ink-hi">{time}</button>
      <span className="w-5 shrink-0 pt-px text-center text-[13px] font-bold leading-[18px]">{r.glyph}</span>
      <div className="min-w-0 flex-1">
        {editing != null ? (
          <input autoFocus value={editing} onChange={(e) => setEditing(e.target.value)} aria-label={t('record.player.clickToEdit')}
            onBlur={() => { if (editing.trim()) r.onEdit?.(editing.trim()); setEditing(null) }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); if (editing.trim()) r.onEdit?.(editing.trim()); setEditing(null) }
              if (e.key === 'Escape') { e.preventDefault(); setEditing(null) }
            }}
            className="w-full border-b border-brand bg-transparent text-[13px] text-ink-hi focus:outline-none" />
        ) : r.onEdit ? (
          <button type="button" onClick={() => setEditing(r.title)} title={t('record.player.clickToEdit')}
            className="block w-full cursor-text break-words text-left text-[13px] leading-[18px] text-ink-hi">{r.title}</button>
        ) : (
          <button type="button" onClick={r.onSeek} className="block w-full break-words text-left text-[13px] leading-[18px] text-ink-hi">{r.title}</button>
        )}
        {r.sub && <p className="mt-0.5 text-[11px] text-ink-low">{r.sub}</p>}
      </div>
      {r.onDelete && (
        <button type="button" onClick={r.onDelete} aria-label={t('common.delete')} title={t('common.delete')}
          className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-low opacity-0 transition-opacity hover:text-fatale focus:opacity-100 group-hover:opacity-100">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
