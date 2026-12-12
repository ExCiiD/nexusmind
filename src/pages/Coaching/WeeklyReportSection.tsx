import { problemLabel } from '@/lib/problemLabel'
import { useCallback, useEffect, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildWeeklyReportSource } from '@/lib/statsExport/sources/screens'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ClipboardCopy, FileBarChart, Link2, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DatePickerChip } from '@/components/ui/date-picker'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ChamferBox } from '@/components/ui/chamfer-box'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ChoiceRail } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import { recurringMistakes, reportToText } from '@/lib/reportCore'
import type { ReportShare, TeamWeeklyReport } from '@/lib/report'
import type { CalendarEvent } from '@/lib/calendar'
import './WeeklyReportSection.css'

function startOfWeek(d: Date): Date {
  const out = new Date(d)
  const day = out.getUTCDay()
  const diff = (day === 0 ? -6 : 1) - day
  out.setUTCDate(out.getUTCDate() + diff)
  out.setUTCHours(0, 0, 0, 0)
  return out
}

const DAY_MS = 86_400_000
const MAX_PERIOD_DAYS = 92 // same bound as periodRange (reportCore)
const isoDay = (d: Date) => d.toISOString().slice(0, 10)

/** Days in [from, to] both inclusive, or null when a date is missing/invalid. */
function periodDays(from: string, to: string): number | null {
  const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`)
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / DAY_MS) + 1
}

/** E9 (docs/PLAN_GESTION_EQUIPE.md): weekly team/player report, computed on demand (no stored snapshot). */
export function WeeklyReportSection({ staffGroups }: { staffGroups: Group[] }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const groupId = staffGroups[0]?.id ?? null
  const group = staffGroups.find((g) => g.id === groupId)
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()).toISOString().slice(0, 10))
  const [mode, setMode] = useState<'week' | 'tournament' | 'period'>('week')
  const [tournaments, setTournaments] = useState<CalendarEvent[]>([])
  const [tournamentId, setTournamentId] = useState('')
  // Period report (PROPOSITION_ANALYSTE § 5): any window of 1-92 days, last 7 days by default.
  const [periodTo, setPeriodTo] = useState(() => isoDay(new Date()))
  const [periodFrom, setPeriodFrom] = useState(() => isoDay(new Date(Date.now() - 6 * DAY_MS)))
  const [conclusions, setConclusions] = useState('')
  const [report, setReport] = useState<TeamWeeklyReport | null>(null)
  const [share, setShare] = useState<ReportShare | null>(null)
  const [sharing, setSharing] = useState(false)
  // 11/12: the players whose box is unfolded.
  const [open, setOpen] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (!groupId) return
    const from = new Date(); from.setDate(from.getDate() - 180)
    const to = new Date(); to.setDate(to.getDate() + 180)
    window.api.calendarListEvents(groupId, from.toISOString(), to.toISOString())
      .then((evs) => {
        const list = evs.filter((e) => e.kind === 'tournament')
        setTournaments(list)
        setTournamentId((prev) => (prev && list.some((e) => e.id === prev)) ? prev : (list[0]?.id ?? ''))
      })
      .catch(() => setTournaments([]))
  }, [groupId])

  const load = useCallback(async () => {
    if (!groupId) return
    if (mode === 'tournament' && !tournamentId) { setReport(null); return }
    if (mode === 'period') {
      const days = periodDays(periodFrom, periodTo)
      if (days === null || days < 1 || days > MAX_PERIOD_DAYS) { setReport(null); return }
    }
    setReport(null)
    setShare(null)
    try {
      setReport(
        mode === 'week' ? await window.api.reportGetWeekly(groupId, weekStart)
        : mode === 'period' ? await window.api.reportGetForPeriod(groupId, periodFrom, periodTo)
        : await window.api.reportGetForEvent(groupId, tournamentId),
      )
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [groupId, weekStart, mode, tournamentId, periodFrom, periodTo, t, toast])

  useEffect(() => { load() }, [load])

  if (staffGroups.length === 0) return null

  const days = periodDays(periodFrom, periodTo)
  const periodInvalid = mode === 'period' && (days === null || days < 1 || days > MAX_PERIOD_DAYS)
  // The analyst's conclusions travel with the copied text and the shared snapshot (period mode only).
  const outgoing = (r: TeamWeeklyReport): TeamWeeklyReport => (mode === 'period' && conclusions.trim() ? { ...r, analystConclusions: conclusions.trim() } : r)

  const copyText = () => {
    if (!report || !group) return
    navigator.clipboard.writeText(reportToText(outgoing(report), group.name))
    toast({ title: t('weeklyReport.copied', { defaultValue: 'Report copied — paste it in Discord or a message' }), variant: 'gold' })
  }

  const shareLink = async () => {
    if (!report || !group) return
    setSharing(true)
    try {
      setShare(await window.api.reportCreateShare(group.id, group.name, outgoing(report)))
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSharing(false)
    }
  }

  const copyShareUrl = async () => {
    if (!share) return
    await navigator.clipboard.writeText(share.url).catch(() => {})
    toast({ title: t('weeklyReport.linkCopied', { defaultValue: 'Link copied' }), variant: 'gold' })
  }

  const revokeShare = async () => {
    if (!share) return
    try { await window.api.reportRevokeShare(share.id); setShare(null) }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }

  // Period shortcut: fill the dates from a tournament of the calendar (the window stays editable).
  const applyTournament = (id: string) => {
    const ev = tournaments.find((e) => e.id === id)
    if (!ev) return
    const start = new Date(ev.startsAt), end = new Date(ev.endsAt)
    setPeriodFrom(isoDay(start))
    // Never beyond the 92-day bound, never before the start.
    setPeriodTo(isoDay(new Date(Math.min(Math.max(end.getTime(), start.getTime()), start.getTime() + (MAX_PERIOD_DAYS - 1) * DAY_MS))))
  }

  const shiftWeek = (deltaDays: number) => {
    const d = new Date(`${weekStart}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + deltaDays)
    setWeekStart(d.toISOString().slice(0, 10))
  }

  const toggle = (id: string) => setOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const arrowOf = (d: 'up' | 'down' | 'flat') => (d === 'up' ? '↑' : d === 'down' ? '↓' : '→')
  const trendClass = (d: 'up' | 'down' | 'flat') => (d === 'up' ? 'text-grave' : d === 'down' ? 'text-win' : 'text-ink-low')
  const verdictText = (e: { problemId: string; verdict: string | null }) => t('weeklyReport.verdictLine', {
    defaultValue: '{{problem}}: {{verdict}}', problem: problemLabel(t, e.problemId),
    verdict: e.verdict ? t(`team.dashboard.verdict.${e.verdict}`, { defaultValue: e.verdict }) : t('weeklyReport.inProgress', { defaultValue: 'in progress' }),
  })
  const reviewsDone = report ? report.players.reduce((sum, p) => sum + p.reviewsDone, 0) : 0

  // 11/12 (DECISIONS, Revue UX point 7: « refaire la page Rapport hebdo comme la Vue d'ensemble de Management »): the
  // staff dashboard's language (06/12) — one chamfered box a player (ChamferBox), the column titles above on one grid,
  // condensed figures — and each box unfolds on the player's full trends, experiments and the winrate's base.
  return (
    <Card className="wr-v">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <CardTitle className="flex items-center gap-2 text-base" title={t('weeklyReport.desc', { defaultValue: 'Volume, form, objectives, experiment verdicts, and mistake trends — computed on demand, not stored.' })}>
            <FileBarChart className="h-5 w-5 text-hextech-gold" />{t('weeklyReport.title', { defaultValue: 'Weekly report' })}
          </CardTitle>
          {/* 06/12 (« formulaires génériques »): the three report modes side by side. */}
          <ChoiceRail label={t('a11y.reportMode')} value={mode} onChange={setMode} size="sm"
            options={[
              { id: 'week' as const, label: t('weeklyReport.modeWeek', { defaultValue: 'Weekly' }) },
              { id: 'period' as const, label: t('weeklyReport.modePeriod', { defaultValue: 'Period' }) },
              { id: 'tournament' as const, label: t('weeklyReport.modeTournament', { defaultValue: 'Post-tournament' }) },
            ]} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* The window and the team's figures on one line, the copy / share actions at its end. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {mode === 'week' ? (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" aria-label={t('weeklyReport.prevWeek', { defaultValue: 'Previous week' })} onClick={() => shiftWeek(-7)}>←</Button>
              <span className="whitespace-nowrap text-sm tabular-nums text-hextech-text-dim">
                {new Date(`${weekStart}T00:00:00Z`).toLocaleDateString(i18n.language)} – {report ? new Date(`${report.weekEnd}T00:00:00Z`).toLocaleDateString(i18n.language) : '…'}
              </span>
              <Button size="sm" variant="outline" aria-label={t('weeklyReport.nextWeek', { defaultValue: 'Next week' })} onClick={() => shiftWeek(7)}>→</Button>
            </div>
          ) : mode === 'period' ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-hextech-text-dim">
              <span className="flex items-center gap-2">
                {t('weeklyReport.periodFrom', { defaultValue: 'From' })}
                <DatePickerChip value={periodFrom} onChange={setPeriodFrom} minToday={false} drop="down" label={t('weeklyReport.periodFrom', { defaultValue: 'From' })} />
              </span>
              <span className="flex items-center gap-2">
                {t('weeklyReport.periodTo', { defaultValue: 'To' })}
                <DatePickerChip value={periodTo} onChange={setPeriodTo} minToday={false} drop="down" label={t('weeklyReport.periodTo', { defaultValue: 'To' })} />
              </span>
              {tournaments.length > 0 && (
                <Select value="" onValueChange={applyTournament}>
                  <SelectTrigger className="h-8 w-64"><SelectValue placeholder={t('weeklyReport.periodFromTournament', { defaultValue: 'Fill the dates from a tournament…' })} /></SelectTrigger>
                  <SelectContent>
                    {tournaments.map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>{ev.title} — {new Date(ev.startsAt).toLocaleDateString(i18n.language)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ) : tournaments.length === 0 ? (
            <p className="text-sm text-hextech-text-dim">{t('weeklyReport.noTournaments', { defaultValue: 'No tournament on the calendar yet — add one as an event in Planning.' })}</p>
          ) : (
            <Select value={tournamentId} onValueChange={setTournamentId}>
              <SelectTrigger aria-label={t('a11y.tournament')} className="h-8 w-72"><SelectValue /></SelectTrigger>
              <SelectContent>
                {tournaments.map((ev) => (
                  <SelectItem key={ev.id} value={ev.id}>{ev.title} — {new Date(ev.startsAt).toLocaleDateString(i18n.language)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {report && report.players.length > 0 && !periodInvalid && (
            <div className="flex items-baseline gap-4 whitespace-nowrap text-sm text-hextech-text-dim" data-testid="wr-kpis">
              <span><b className="wr-kpi">{report.totalGames}</b>{t('weeklyReport.kpi.games', { defaultValue: 'games' })}</span>
              <span><b className="wr-kpi">{report.avgWinrate === null ? '—' : `${report.avgWinrate}%`}</b>{t('weeklyReport.kpi.winrate', { defaultValue: 'average winrate' })}</span>
              <span><b className="wr-kpi">{reviewsDone}/{report.totalGames}</b>{t('weeklyReport.kpi.reviews', { defaultValue: 'reviews' })}</span>
            </div>
          )}
          {report && report.players.length > 0 && !periodInvalid && (
            <div className="ml-auto flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={copyText}>
                <ClipboardCopy className="mr-1 h-3.5 w-3.5" />{t('weeklyReport.copy', { defaultValue: 'Copy as text' })}
              </Button>
              <Button size="sm" variant="outline" onClick={shareLink} disabled={sharing}>
                {sharing ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Link2 className="mr-1 h-3.5 w-3.5" />}
                {t('weeklyReport.share', { defaultValue: 'Share link' })}
              </Button>
              {/* Export des stats (12/12): the report as shown (same staff rights), the last button of the row. */}
              <ExportMenu source={group ? buildWeeklyReportSource(report, group.name, `${new Date(`${report.weekStart}T00:00:00Z`).toLocaleDateString(i18n.language)} – ${new Date(`${report.weekEnd}T00:00:00Z`).toLocaleDateString(i18n.language)}`, t(`statsExport.reportMode.${mode}`), t, exportLang(i18n.language)) : null} />
            </div>
          )}
        </div>
        {mode === 'period' && (
          <p className={cn('text-xs', periodInvalid ? 'text-hextech-red' : 'text-hextech-text-dim')}>
            {periodInvalid
              ? t('weeklyReport.periodInvalid', { defaultValue: 'Pick a window of 1 to {{max}} days, the end not before the start.', max: MAX_PERIOD_DAYS })
              : t('weeklyReport.periodHint', { defaultValue: 'Compared with the {{days}} days before.', days })}
          </p>
        )}
        {share && (
          <div className="flex items-center gap-2 rounded-lg border border-hextech-border-dim p-2">
            <Input readOnly value={share.url} className="flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button size="sm" variant="outline" aria-label={t('common.copy')} onClick={copyShareUrl}><ClipboardCopy className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant="ghost" onClick={revokeShare} className="text-hextech-text-dim">{t('weeklyReport.revokeLink', { defaultValue: 'Revoke' })}</Button>
          </div>
        )}

        {periodInvalid || (mode === 'tournament' && tournaments.length === 0) ? null : report === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
        ) : report.players.length === 0 ? (
          <p className="text-sm text-hextech-text-dim">{t('weeklyReport.noPlayers', { defaultValue: 'No players in this group yet.' })}</p>
        ) : (
          <>
            <div className="wr-wrap">
              <div className="wr-grid text-[13px]" role="table" aria-label={t('weeklyReport.title', { defaultValue: 'Weekly report' })}>
                <div className="wr-row wr-head" role="row">
                  <span role="columnheader">{t('weeklyReport.col.player', { defaultValue: 'Player' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.games', { defaultValue: 'Games' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.winrate', { defaultValue: 'Winrate' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.reviews', { defaultValue: 'Reviews' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.topMistake', { defaultValue: 'Top mistake' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.objectives', { defaultValue: 'Objectives' })}</span>
                  <span role="columnheader">{t('weeklyReport.col.experiments', { defaultValue: 'Experiments' })}</span>
                  <span role="columnheader"><span className="sr-only">{t('weeklyReport.col.detail', { defaultValue: 'Detail' })}</span></span>
                </div>
                {report.players.map((p) => {
                  const top = p.mistakeTrends[0]
                  const isOpen = open.has(p.playerId)
                  const decided = p.decidedGames ?? p.gamesPlayed
                  const unknown = p.gamesPlayed - decided
                  const detailId = `wr-detail-${p.playerId}`
                  return (
                    <ChamferBox key={p.playerId} data-testid="wr-box" tone={p.gamesPlayed === 0 ? 'muted' : 'default'} active={isOpen} innerClassName="wr-in">
                      <div role="row" className="wr-row wr-line">
                        <span role="cell" className="truncate font-semibold text-ink-hi">{p.displayName}</span>
                        {p.gamesPlayed === 0 ? (
                          <span role="cell" className="wr-empty"><span className="wr-empty-mark" aria-hidden />{t('weeklyReport.noGames', { defaultValue: 'No game over this period' })}</span>
                        ) : <>
                          <span role="cell" className="tabular-nums text-ink">{p.gamesPlayed}</span>
                          <span role="cell" className="whitespace-nowrap tabular-nums text-ink">
                            {p.winrate === null ? '—' : <span className="wr-num">{p.winrate}%</span>}
                            {unknown > 0 && <span className="ml-1 text-[11px] text-ink-low" title={t('weeklyReport.winrateBaseHelp', { defaultValue: '{{unknown}} game(s) without a Riot result (customs) are out of the winrate.', unknown })}>{t('weeklyReport.winrateBase', { defaultValue: 'of {{decided}}', decided })}</span>}
                          </span>
                          <span role="cell" className="whitespace-nowrap tabular-nums text-ink">{p.reviewsDone}/{p.gamesPlayed}</span>
                          <span role="cell" data-col="mistake" data-label={t('weeklyReport.col.topMistake', { defaultValue: 'Top mistake' })} className="wr-clamp text-ink" title={top ? `${top.label} (${top.lastWeek}→${top.thisWeek})` : undefined}>
                            {top ? <>{top.label} <span className={cn('whitespace-nowrap', trendClass(top.direction))}>{arrowOf(top.direction)} {top.lastWeek}→{top.thisWeek}</span></> : <span className="text-ink-low">—</span>}
                          </span>
                          <span role="cell" className="whitespace-nowrap tabular-nums text-ink">{p.objectivesAssigned > 0 ? `${p.objectivesCompleted}/${p.objectivesAssigned}` : <span className="text-ink-low">—</span>}</span>
                          <span role="cell" data-col="experiments" data-label={t('weeklyReport.col.experiments', { defaultValue: 'Experiments' })} className="wr-clamp text-ink">
                            {p.experimentVerdicts.length === 0 ? <span className="text-ink-low">—</span> : p.experimentVerdicts.map(verdictText).join(', ')}
                          </span>
                        </>}
                        <span role="cell" className="flex justify-end">
                          <button type="button" data-testid="wr-toggle" className="wr-toggle" aria-expanded={isOpen} aria-controls={detailId}
                            aria-label={t(isOpen ? 'weeklyReport.collapse' : 'weeklyReport.expand', { defaultValue: isOpen ? 'Fold {{name}}' : 'Unfold {{name}}', name: p.displayName })}
                            onClick={() => toggle(p.playerId)}>
                            <ChevronDown className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-180')} aria-hidden />
                          </button>
                        </span>
                      </div>
                      {isOpen && (
                        <div id={detailId} className="wr-detail">
                          <div>
                            <p className="wr-label">{t('weeklyReport.detail.trends', { defaultValue: 'Mistake trends (period before → this one)' })}</p>
                            {p.mistakeTrends.length === 0 ? <span className="text-ink-low">{t('weeklyReport.detail.noTrend', { defaultValue: 'No mistake recorded.' })}</span> : (
                              <div className="flex flex-wrap gap-1.5">
                                {p.mistakeTrends.map((m) => (
                                  <span key={m.label} className="wr-chip">{m.label} <span className={trendClass(m.direction)}>{m.lastWeek}→{m.thisWeek}</span></span>
                                ))}
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="wr-label">{t('weeklyReport.col.winrate', { defaultValue: 'Winrate' })}</p>
                            <p className="text-ink">{p.gamesPlayed === 0 ? '—' : t('weeklyReport.detail.winrateBase', { defaultValue: 'Over {{decided}} of {{games}} games with a known result.', decided, games: p.gamesPlayed })}</p>
                            {unknown > 0 && <p className="text-ink-low">{t('weeklyReport.winrateBaseHelp', { defaultValue: '{{unknown}} game(s) without a Riot result (customs) are out of the winrate.', unknown })}</p>}
                          </div>
                          <div>
                            <p className="wr-label">{t('weeklyReport.col.reviews', { defaultValue: 'Reviews' })} · {t('weeklyReport.col.experiments', { defaultValue: 'Experiments' })}</p>
                            <p className="text-ink">{t('weeklyReport.detail.reviews', { defaultValue: '{{done}} done · {{pending}} pending', done: p.reviewsDone, pending: p.reviewsPending })}</p>
                            {p.experimentVerdicts.map((e, i) => <p key={`${e.problemId}-${i}`} className="text-ink">{verdictText(e)}</p>)}
                          </div>
                        </div>
                      )}
                    </ChamferBox>
                  )
                })}
              </div>
            </div>
            {/* 10/12 counter-audit: the team's recurring mistakes in every mode (the week's own data, computed here when
                the report does not carry them), under the boxes. */}
            {(() => {
              const recurring = report.recurringMistakes ?? recurringMistakes(report.players)
              return (
                <div className="rounded-lg border border-hextech-border-dim p-3">
                  <p className="wr-label mb-2">{t('weeklyReport.recurring.title', { defaultValue: 'Recurring mistakes' })}</p>
                  {recurring.length === 0 ? (
                    <p className="text-sm text-hextech-text-dim">{t('weeklyReport.recurring.none', { defaultValue: 'No mistake recorded over this period.' })}</p>
                  ) : (
                    <ul className="grid gap-x-8 gap-y-1 text-sm text-hextech-text xl:grid-cols-2">
                      {recurring.map((m) => (
                        <li key={m.label} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                          <span className="font-medium text-hextech-text-bright">{m.label}</span>
                          <span className="text-hextech-text-dim">
                            {t('weeklyReport.recurring.line', { defaultValue: '{{count}} (before: {{previous}}) · {{players}} player(s)', count: m.count, previous: m.previousCount, players: m.players })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )
            })()}
            {mode === 'period' && (
              <div className="space-y-1">
                <label htmlFor="period-conclusions" className="wr-label">{t('weeklyReport.conclusions.label', { defaultValue: 'Analyst conclusions' })}</label>
                <Textarea
                  id="period-conclusions" value={conclusions} maxLength={2000} rows={4}
                  onChange={(e) => setConclusions(e.target.value)}
                  placeholder={t('weeklyReport.conclusions.placeholder', { defaultValue: 'What the team should take from this period…' })}
                />
                <p className="text-xs text-hextech-text-dim">{t('weeklyReport.conclusions.hint', { defaultValue: 'Added to the copied text and the shared link.' })}</p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
