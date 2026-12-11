import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { FileDown, FileSpreadsheet, FileUp, Loader2, Plus, Search, Share2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChoiceRail, ToggleChip } from '@/components/ui/game-controls'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useCollab } from '@/hooks/useCollab'
import { useToast } from '@/hooks/useToast'
import { DDRAGON_BASE } from '@/lib/ddragon'
import { cn } from '@/lib/utils'
import {
  LANES, VERDICTS, boardTiles, emptyFilter, filterBoard, isPlaceholder, groupPagesByKeystone, isLane, verdictSpread,
  type BoardFilter, type Lane, type RuneInfo, type RunePageRow,
} from '@/lib/matchupBoardCore'
import { KeystoneRail, RunePageStrip, useRuneIndex } from './RuneBits'
import { sheetPath } from './MatchupSheetPage'
import { MatchupTile } from './MatchupTile'
import { RunesPanel, useRuneImport } from './RunesPanel'
import { TeamBoards } from './TeamBoards'
import { ImportDialog } from './ImportDialog'
import { ShareDialog } from './ShareDialog'
import { useMatchupData, useRuneTree } from './useMatchupData'
import { VERDICT_VAR } from './verdict'

type View = 'board' | 'runes' | 'team'
const PREF_KEY = 'ascend:matchups:last'

function lastBoard(): { champion: string | null; lane: Lane } {
  try {
    const v = JSON.parse(localStorage.getItem(PREF_KEY) ?? 'null')
    return { champion: typeof v?.champion === 'string' ? v.champion : null, lane: isLane(v?.lane) ? v.lane : 'top' }
  } catch { return { champion: null, lane: 'top' } }
}

/**
 * « Fiches matchup » (DECISIONS 10/12/2026): one board per champion and lane, one card per opposing champion, quick
 * filters and search; the rune selector by keystone; the group's shared boards. Exports CSV / PDF of the open board.
 * The page never scrolls: the champion column and the board each scroll inside their own panel.
 */
export function MatchupsPage() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const { champions } = useAllChampions()
  const styles = useRuneTree()
  const index = useRuneIndex(styles)
  const { rows, pages, loading, available, reload } = useMatchupData()
  const collab = useCollab()
  const [view, setView] = useState<View>('board')
  const [newBuild, setNewBuild] = useState(false)
  const [{ champion, lane }, setBoard] = useState(lastBoard)
  const [filter, setFilter] = useState<BoardFilter>(emptyFilter)
  // Chief 10/12: a sheet opens as its own page (/matchups/sheet), not a pop-up.
  const navigate = useNavigate()
  const openSheet = (opponent: string) => { if (champion) navigate(sheetPath(champion, lane, opponent)) }
  const [picker, setPicker] = useState<'champion' | 'opponent' | null>(null)
  const [busy, setBusy] = useState<'csv' | 'pdf' | 'share' | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const nameOf = useMemo(() => {
    const m = new Map(champions.map((c) => [c.key, c.name]))
    return (k: string) => m.get(k) ?? k
  }, [champions])

  // My champions: the ones with a board (cards or pages), most cards first; the open one stays listed even when empty.
  const myChampions = useMemo(() => {
    const n = new Map<string, number>()
    for (const r of rows) n.set(r.champion, (n.get(r.champion) ?? 0) + 1)
    for (const p of pages) if (p.champion && !n.has(p.champion)) n.set(p.champion, 0)
    if (champion && !n.has(champion)) n.set(champion, 0)
    return [...n.entries()].sort((a, b) => b[1] - a[1] || nameOf(a[0]).localeCompare(nameOf(b[0]))).map(([k, count]) => ({ key: k, count }))
  }, [rows, pages, champion, nameOf])

  useEffect(() => {
    if (!champion && myChampions.length) setBoard((b) => ({ ...b, champion: myChampions[0].key }))
  }, [champion, myChampions])
  useEffect(() => {
    try { localStorage.setItem(PREF_KEY, JSON.stringify({ champion, lane })) } catch { /* private mode */ }
  }, [champion, lane])

  const boardRows = useMemo(() => rows.filter((r) => r.champion === champion && r.lane === lane), [rows, champion, lane])
  // User 10/12: every champion commonly played on the lane is on the board from the start, as a tile to fill.
  const tiles = useMemo(() => (champion ? boardTiles(boardRows, champion, lane, champions) : boardRows), [boardRows, champion, lane, champions])
  const shown = useMemo(() => filterBoard(tiles, filter, pages, nameOf), [tiles, filter, pages, nameOf])
  const spread = useMemo(() => verdictSpread(boardRows), [boardRows])
  const pageById = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages])
  const boardPages = useMemo(() => pages.filter((p) => boardRows.some((r) => r.runePageId === p.id)), [pages, boardRows])
  const keystoneCounts = useMemo(() => new Map(groupPagesByKeystone(boardPages, styles).groups.map((g) => [g.keystone.id, boardRows.filter((r) => r.runePageId && pageById.get(r.runePageId)?.keystoneId === g.keystone.id).length])), [boardPages, styles, boardRows, pageById])
  const laneCounts = useMemo(() => new Map(LANES.map((l) => [l, rows.filter((r) => r.champion === champion && r.lane === l).length])), [rows, champion])
  const teamGroups = collab.groups

  const exportAs = async (format: 'csv' | 'pdf') => {
    if (!champion || !window.api?.matchupsExport) return
    setBusy(format)
    const names = Object.fromEntries([champion, ...boardRows.map((r) => r.opponent)].map((k) => [k, nameOf(k)]))
    const r = await window.api.matchupsExport(champion, lane, format, i18n.language?.startsWith('fr') ? 'fr' : 'en', names).catch(() => 'failed' as const)
    setBusy(null)
    if (r === 'ok') toast({ title: t(`matchups.exported.${format}`) })
    else if (r === 'empty') toast({ title: t('matchups.exportEmpty') })
    else if (r !== 'canceled') toast({ title: t('matchups.exportFailed'), variant: 'destructive' })
  }

  if (!available) {
    return (
      <div className="flex h-full flex-col gap-2">
        <h1 className="t-page">{t('matchups.title')}</h1>
        <p className="text-sm text-ink-low">{t('matchups.desktopOnly')}</p>
      </div>
    )
  }

  const toggleVerdict = (v: (typeof VERDICTS)[number]) =>
    setFilter((f) => ({ ...f, verdicts: f.verdicts.includes(v) ? f.verdicts.filter((x) => x !== v) : [...f.verdicts, v] }))

  return (
    <div className="animate-fade-in flex h-full min-h-0 flex-col gap-3" data-testid="matchups-page">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="t-page">{t('matchups.title')}</h1>
        <ChoiceRail size="sm" label={t('matchups.viewLabel')} value={view} onChange={(v) => { setNewBuild(false); setView(v) }}
          options={[
            { id: 'board', label: t('matchups.view.board') },
            { id: 'runes', label: t('matchups.view.runes') },
            ...(teamGroups.length ? [{ id: 'team' as const, label: t('matchups.view.team') }] : []),
          ]} />
        {view === 'board' && champion && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {/* User 10/12: import many cards at once (file, Google Sheets link, share code), share with anyone. */}
            <Button size="sm" variant="outline" onClick={() => setImportOpen(true)} data-testid="import-open"><FileUp className="mr-1 h-4 w-4" />{t('matchups.bulk.button')}</Button>
            <Button size="sm" variant="outline" onClick={() => setShareOpen(true)} disabled={busy !== null || boardRows.length === 0} data-testid="share-board">
              <Share2 className="mr-1 h-4 w-4" />{t('matchups.share.open')}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exportAs('csv')} disabled={busy !== null || boardRows.length === 0} data-testid="export-csv">
              {busy === 'csv' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-1 h-4 w-4" />}CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => void exportAs('pdf')} disabled={busy !== null || boardRows.length === 0} data-testid="export-pdf">
              {busy === 'pdf' ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FileDown className="mr-1 h-4 w-4" />}PDF
            </Button>
          </div>
        )}
      </div>

      {view === 'team' ? (
        <TeamBoards groups={teamGroups} nameOf={nameOf} index={index} />
      ) : view === 'runes' ? (
        <RunesPanel styles={styles} index={index} pages={pages} champion={champion} lane={lane} openNew={newBuild} onPagesChange={() => void reload()} />
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 grid-cols-[208px_minmax(0,1fr)] xl:grid-cols-[232px_minmax(0,1fr)]">
          {/* Champion column */}
          {/* Audit beta.2 I13: the column runs the board's full height; the builds list takes the rest. */}
          <aside className="flex h-full min-h-0 flex-col gap-2 rounded-xl border border-rule bg-surface/60 p-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.myChampions')}</span>
              <Button size="icon" variant="ghost" className="h-7 w-7" title={t('matchups.addChampion')} aria-label={t('matchups.addChampion')} onClick={() => setPicker('champion')} data-testid="add-champion"><Plus className="h-4 w-4" /></Button>
            </div>
            <ul className="relative max-h-[50%] min-h-0 shrink-0 space-y-1 overflow-y-auto">
              {myChampions.length === 0 && !loading && (
                <li><button type="button" onClick={() => setPicker('champion')} className="w-full rounded-md border border-dashed border-rule p-3 text-left text-xs text-ink-low hover:bg-raised">{t('matchups.pickFirst')}</button></li>
              )}
              {myChampions.map((c) => (
                <li key={c.key}>
                  <button type="button" onClick={() => { setBoard((b) => ({ ...b, champion: c.key })); setFilter(emptyFilter()) }}
                    aria-current={c.key === champion ? 'true' : undefined}
                    className={cn('flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left', c.key === champion ? 'bg-brand/15 ring-1 ring-brand/60' : 'hover:bg-raised')}>
                    <ChampIcon championKey={c.key} size={28} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink-hi">{nameOf(c.key)}</span>
                    <span className="text-xs tabular-nums text-ink-low">{c.count}</span>
                  </button>
                </li>
              ))}
            </ul>
            {champion && (
              <ChampionBuilds pages={pages.filter((p) => p.champion === champion && (p.lane == null || p.lane === lane))} index={index} onAll={() => { setNewBuild(false); setView('runes') }} onAdd={() => { setNewBuild(true); setView('runes') }} />
            )}
          </aside>

          {!champion ? (
            <div className="flex items-center justify-center rounded-xl border border-dashed border-rule text-sm text-ink-low">{t('matchups.pickFirst')}</div>
          ) : (
            <div className="flex min-h-0 flex-col gap-3">
              {/* Champion header */}
              <section className="relative shrink-0 overflow-hidden rounded-xl border border-rule bg-surface" data-testid="board-header">
                <img src={`${DDRAGON_BASE}/cdn/img/champion/splash/${champion}_0.jpg`} alt="" aria-hidden
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_22%] opacity-25" />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--surface)] via-[color-mix(in_srgb,var(--surface)_80%,transparent)] to-transparent" aria-hidden />
                <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 p-3">
                  <ChampIcon championKey={champion} size={52} />
                  <div className="min-w-0">
                    <h2 className="truncate font-['Big_Shoulders_Display'] text-2xl font-extrabold uppercase leading-none tracking-wide text-ink-hi">{nameOf(champion)}</h2>
                    <p className="mt-1 text-xs text-ink-low">{t('matchups.cardsCount', { count: boardRows.length })} · {t('matchups.toFill', { count: tiles.length - boardRows.length })}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1" role="radiogroup" aria-label={t('matchups.lane')}>
                    {LANES.map((l) => (
                      <button key={l} type="button" role="radio" aria-checked={lane === l} onClick={() => { setBoard((b) => ({ ...b, lane: l })); setFilter(emptyFilter()) }}
                        className={cn('rounded-md border px-2.5 py-1 text-xs font-bold uppercase', lane === l ? 'border-brand bg-brand text-brand-on' : 'border-rule bg-surface/70 text-ink hover:bg-raised')}>
                        {t(`matchups.lanes.${l}`)}{(laneCounts.get(l) ?? 0) > 0 && <span className="ml-1 font-normal opacity-80">{laneCounts.get(l)}</span>}
                      </button>
                    ))}
                  </div>
                  {/* Verdict spread: a plain segmented bar (no curve), one segment per verdict. */}
                  <div className="ml-auto flex min-w-[200px] flex-col gap-1">
                    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-rule/60" aria-hidden>
                      {VERDICTS.map((v) => spread[v] > 0 && <span key={v} style={{ flex: spread[v], background: VERDICT_VAR[v] }} />)}
                      {spread.none > 0 && <span style={{ flex: spread.none }} className="bg-rule" />}
                    </div>
                    <div className="flex flex-wrap gap-x-2.5 text-[11px] text-ink-low">
                      {VERDICTS.map((v) => spread[v] > 0 && (
                        <span key={v} className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm" style={{ background: VERDICT_VAR[v] }} />{t(`matchups.verdicts.${v}`)} {spread[v]}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </section>

              {/* Filters */}
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-low" aria-hidden />
                  <Input value={filter.search} onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))} placeholder={t('matchups.search')} aria-label={t('matchups.search')} className="h-8 pl-8 text-sm" data-testid="matchup-search" />
                </div>
                {VERDICTS.map((v) => (
                  <ToggleChip key={v} pressed={filter.verdicts.includes(v)} onPressedChange={() => toggleVerdict(v)} style={{ boxShadow: `inset 3px 0 0 ${VERDICT_VAR[v]}` }}>
                    {t(`matchups.verdicts.${v}`)}
                  </ToggleChip>
                ))}
                <ToggleChip pressed={filter.filledOnly} onPressedChange={(v) => setFilter((f) => ({ ...f, filledOnly: v }))}>{t('matchups.filledOnly')}</ToggleChip>
                {boardPages.length > 0 && (
                  <KeystoneRail styles={styles.filter((s) => s.slots[0].some((k) => (keystoneCounts.get(k.id) ?? 0) > 0))} index={index}
                    selected={filter.keystoneId} onSelect={(id) => setFilter((f) => ({ ...f, keystoneId: id }))} counts={keystoneCounts} />
                )}
                {(filter.search || filter.verdicts.length || filter.keystoneId != null || filter.filledOnly) ? (
                  <Button size="sm" variant="ghost" onClick={() => setFilter(emptyFilter())}><X className="mr-1 h-3.5 w-3.5" />{t('matchups.clearFilters')}</Button>
                ) : null}
              </div>

              {/* The board */}
              <div className="relative min-h-0 flex-1 overflow-y-auto rounded-xl border border-rule bg-surface/30 p-3" data-testid="board-grid">
                {loading ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : (
                  <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
                    <li>
                      <button type="button" onClick={() => setPicker('opponent')} data-testid="add-matchup"
                        className="flex h-full min-h-[148px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-rule-strong text-sm font-semibold text-ink-low transition-colors hover:border-brand hover:text-ink-hi">
                        <Plus className="h-6 w-6" />{t('matchups.addMatchup')}<span className="px-4 text-center text-[11px] font-normal">{t('matchups.addMatchupHint')}</span>
                      </button>
                    </li>
                    {shown.filter((r) => !isPlaceholder(r)).map((r) => (
                      <li key={r.id}>
                        <MatchupTile row={r} name={nameOf(r.opponent)} page={r.runePageId ? pageById.get(r.runePageId) : undefined} index={index}
                          onOpen={() => openSheet(r.opponent)} />
                      </li>
                    ))}
                    {shown.length === 0 && boardRows.length > 0 && (
                      <li className="col-span-full text-sm text-ink-low">{t('matchups.noMatch')}</li>
                    )}
                  </ul>
                )}
                {!loading && shown.some(isPlaceholder) && (
                  <section className="mt-4" data-testid="board-todo">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.todoTitle', { count: shown.filter(isPlaceholder).length })}</h3>
                    <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(168px,1fr))]">
                      {shown.filter(isPlaceholder).map((r) => (
                        <li key={r.id}>
                          <MatchupTile row={r} name={nameOf(r.opponent)} page={undefined} index={index} onOpen={() => openSheet(r.opponent)} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ChampionPicker open={picker !== null} onOpenChange={(v) => { if (!v) setPicker(null) }}
        title={picker === 'opponent' ? t('matchups.pickOpponent') : t('matchups.addChampion')}
        exclude={picker === 'opponent' ? [champion ?? '', ...tiles.map((r) => r.opponent)] : myChampions.map((c) => c.key)}
        onPick={(key) => {
          if (picker === 'opponent') openSheet(key)
          else { setBoard((b) => ({ ...b, champion: key })); setFilter(emptyFilter()); setView('board') }
          setPicker(null)
        }} />

      {champion && (
        <ShareDialog open={shareOpen} onOpenChange={setShareOpen} champion={champion} lane={lane} championName={nameOf(champion)} groups={teamGroups}
          onExport={(f) => void exportAs(f)} exporting={busy !== null} />
      )}
      {champion && (
        <ImportDialog open={importOpen} onOpenChange={setImportOpen} champion={champion} lane={lane} rows={rows} champions={champions} nameOf={nameOf}
          onDone={(tg) => { setBoard(tg); setView('board'); void reload() }} />
      )}
    </div>
  )
}

/** Champion search: a grid of icons, filtered as you type (Data Dragon list). */
function ChampionPicker({ open, onOpenChange, title, exclude, onPick }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  title: string
  exclude: string[]
  onPick: (key: string) => void
}) {
  const { t } = useTranslation()
  const { champions } = useAllChampions()
  const [q, setQ] = useState('')
  useEffect(() => { if (open) setQ('') }, [open])
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const list = useMemo(() => {
    const skip = new Set(exclude)
    const f = fold(q.trim())
    return champions.filter((c) => !skip.has(c.key) && (!f || fold(c.name).includes(f) || fold(c.key).includes(f)))
  }, [champions, exclude, q])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(560px,88vh)] max-w-xl flex-col gap-3" data-testid="champion-picker">
        <DialogTitle className="t-section">{title}</DialogTitle>
        <DialogDescription className="sr-only">{t('matchups.search')}</DialogDescription>
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('matchups.searchChampion')} aria-label={t('matchups.searchChampion')}
          onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) onPick(list[0].key) }} />
        <ul className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(76px,1fr))] content-start gap-1.5 overflow-y-auto pr-1">
          {list.map((c) => (
            <li key={c.key}>
              <button type="button" onClick={() => onPick(c.key)} className="flex w-full flex-col items-center gap-1 rounded-md p-1.5 hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-link">
                <ChampIcon championKey={c.key} size={44} />
                <span className="w-full truncate text-center text-[11px] text-ink">{c.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

/** The open champion's rune builds for this lane, under the champion list: one click imports a build into the client. */
function ChampionBuilds({ pages, index, onAll, onAdd }: { pages: RunePageRow[]; index: Map<number, RuneInfo>; onAll: () => void; onAdd: () => void }) {
  const { t } = useTranslation()
  const importPage = useRuneImport()
  const canImport = typeof window.api?.runePagesImport === 'function'
  return (
    <section className="flex min-h-0 flex-1 flex-col gap-1.5 border-t border-rule pt-2" data-testid="champion-builds">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.builds')}</span>
        <button type="button" onClick={onAll} className="text-[11px] font-semibold text-link hover:underline">{t('matchups.allBuilds')}</button>
      </div>
      <ul className="relative flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {pages.length === 0 && <li className="px-1 text-xs text-ink-low">{t('matchups.noBuilds')}</li>}
        {pages.map((p) => (
          <li key={p.id} className="flex min-w-0 flex-col gap-1 rounded-md border border-rule bg-raised/30 p-1.5">
            <span className="truncate text-xs font-semibold text-ink-hi">{p.name}</span>
            <span className="flex min-w-0 items-center gap-1">
              <RunePageStrip page={p} index={index} compact />
              {canImport && (
                <Button size="icon" variant="ghost" className="ml-auto h-7 w-7 shrink-0" title={t('matchups.runes.import')} aria-label={t('matchups.runes.import')} onClick={() => void importPage(p)}>
                  <FileDown className="h-3.5 w-3.5" />
                </Button>
              )}
            </span>
          </li>
        ))}
        {/* The rest of the column: a new build (opens the builds view). */}
        <li className="flex min-h-[52px] flex-1">
          <button type="button" onClick={onAdd} className="flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-rule-strong text-xs font-semibold text-ink-low transition-colors hover:border-brand hover:text-ink-hi" data-testid="champion-builds-add">
            <Plus className="h-4 w-4" />{t('matchups.runes.addTitle')}
          </button>
        </li>
      </ul>
    </section>
  )
}
