import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMs } from '@/lib/mediaCore'

export type SideTab = 'notes' | 'mistakes' | 'bookmarks'

/** A page's own tab after Notes · Erreurs · Repères (the record player's Clips and Partager, audit v2 07/12). */
export interface SideExtraTab {
  id: string
  /** The tab's visible label (an icon and a count fit the 248 px panel); `title` names it. */
  label: ReactNode
  title: string
  content: ReactNode
  /** Its lines again under another tab's (the « rest » of the panel); none: it is not repeated. */
  restContent?: ReactNode
  /** The count shown in its « rest » heading. */
  count?: number
}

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
function readTab(): string {
  try {
    const v = localStorage.getItem(TAB_KEY)
    if (v) return v
  } catch { /* per-device convenience */ }
  return 'mistakes'
}

/**
 * The record player's side panel, direction A (29/11, record-player-1-lecture.png): tabs Notes · Erreurs · Repères
 * with their counts, each a list of annotated lines (time, glyph, fact, « Mineure · auto »). A click on a line seeks;
 * the × on hover deletes; a note's text is edited in place. While the detected mistakes are on their way
 * (« replay instantané »), the Erreurs tab says so over empty lines. The chosen tab is kept per device.
 */
export function RecordSidePanel({ side, rows, counts, mistakesPending, dialog, onHide, extraTabs = [], baseTabs = SIDE_TABS, hideLabel }: {
  side: 'left' | 'right'
  rows: Record<SideTab, SideRow[]>
  counts: Record<SideTab, number | null>
  mistakesPending?: boolean
  /** The open pop-over's tab: the panel shows it while it is open (E → Erreurs, B → Repères, N → Notes). */
  dialog?: SideTab | null
  onHide?: () => void
  /** Tabs after the base ones (the record player's Clips · Partager): their content scrolls in the same panel. */
  extraTabs?: SideExtraTab[]
  /** The base tabs shown (none on a YouTube-only recording). */
  baseTabs?: SideTab[]
  hideLabel?: string
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<string>(readTab)
  const ids = [...baseTabs, ...extraTabs.map((x) => x.id)]
  const tab = dialog ?? (ids.includes(picked) ? picked : ids[0])
  const extra = extraTabs.find((x) => x.id === tab)
  const pick = (next: string) => {
    setPicked(next)
    try { localStorage.setItem(TAB_KEY, next) } catch { /* per-device convenience */ }
  }
  const labels: Record<SideTab, string> = { notes: t('record.player.notes'), mistakes: t('record.player.mistakesLabel'), bookmarks: t('record.player.marks') }
  const empty: Record<SideTab, string> = { notes: t('recordPlayer.emptyNotes'), mistakes: t('recordPlayer.emptyMistakes'), bookmarks: t('recordPlayer.emptyMarks') }
  const list = extra ? [] : rows[tab as SideTab]

  return (
    <aside className={cn('absolute inset-0 flex flex-col overflow-hidden rounded-md border border-rule bg-surface', side === 'left' && 'order-first')}
      data-testid="record-side-panel" aria-label={t('recordPlayer.tabs.label')}>
      {/* R-2 (29/11): only the tabs are in the tablist; ← → move between them, one Tab stop. */}
      <div className="flex items-stretch border-b border-rule px-2">
      <div className="flex flex-1 items-stretch" role="tablist" aria-label={t('recordPlayer.tabs.label')}>
        {ids.map((id) => {
          const x = extraTabs.find((e) => e.id === id)
          return (
          <button key={id} id={`side-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="side-tabpanel" tabIndex={tab === id ? 0 : -1}
            title={x?.title} aria-label={x?.title}
            onClick={() => pick(id)} onMouseDown={(e) => e.preventDefault()} onKeyDown={tabArrows(ids, tab, pick, 'side-tab-')} data-testid={`side-tab-${id}`}
            className={cn('-mb-px flex flex-1 items-center justify-center gap-1 whitespace-nowrap border-b-2 px-1 pb-2.5 pt-3 text-[12px] transition-colors min-[1440px]:text-[13px]',
              x && 'flex-none px-1.5',
              tab === id ? 'border-brand font-semibold text-ink-hi' : 'border-transparent text-ink hover:text-ink-hi')}>
            {x ? x.label : <>{labels[id as SideTab]} <span className="tabular-nums">{counts[id as SideTab] ?? t('recordPlayer.pending')}</span></>}
          </button>
          )
        })}
      </div>
        {onHide && (
        <button type="button" onClick={onHide} title={hideLabel ?? t('recordPlayer.bar.hidePanel')} aria-label={hideLabel ?? t('recordPlayer.bar.hidePanel')}
          className="my-auto ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1.5" role="tabpanel" id="side-tabpanel" aria-labelledby={`side-tab-${tab}`} tabIndex={0}>
        {extra?.content}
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
        {!extra && list.length === 0 && !(tab === 'mistakes' && mistakesPending) && (
          <p className="px-4 py-3 text-[12px] text-ink-low">{empty[tab as SideTab]}</p>
        )}
        {/* Audit v2 (07/12, user: no frame emptier than its content): the chosen tab comes first, then the other lists of
            the game under their heading (a click on one opens its tab). The panel is as tall as the video: it shows them. */}
        {baseTabs.filter((id) => id !== tab && rows[id].length > 0).map((id) => (
          <section key={`rest-${id}`} className="mt-1 border-t border-rule/70 pt-1" data-testid={`side-rest-${id}`}>
            <button type="button" onClick={() => pick(id)} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-low hover:text-ink-hi">
              {labels[id]} <span className="tabular-nums">{rows[id].length}</span>
            </button>
            {rows[id].map((r) => <Row key={r.id} r={r} />)}
          </section>
        ))}
        {extraTabs.filter((x) => x.id !== tab && x.restContent).map((x) => (
          <section key={`rest-${x.id}`} className="mt-1 border-t border-rule/70 pt-1" data-testid={`side-rest-${x.id}`}>
            <button type="button" onClick={() => pick(x.id)} className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-low hover:text-ink-hi">
              {x.title}{x.count != null && <span className="tabular-nums"> {x.count}</span>}
            </button>
            {x.restContent}
          </section>
        ))}
      </div>
      {/* The base tabs end on how to add a line (the panel is as tall as the video: it says what fills it). */}
      {!extra && (
        <p className="shrink-0 border-t border-rule px-4 py-2 text-[11px] leading-4 text-ink-low" data-testid="side-panel-hint">
          <kbd className="mr-1.5 rounded border border-rule px-1 font-sans text-[10px] text-ink">{({ notes: 'N', mistakes: 'E', bookmarks: 'B' } as Record<SideTab, string>)[tab as SideTab]}</kbd>
          {t(`recordPlayer.addHint.${tab}`)}
        </p>
      )}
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
