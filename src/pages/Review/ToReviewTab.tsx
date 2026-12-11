import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loader2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChampName } from '@/components/ChampName'
import { championDisplayName } from '@/lib/championDisplay'
import { cn } from '@/lib/utils'
import { fmtDate } from '@/lib/format'
import { outcomeChip, outcomeOf, outcomeShort, outcomeTitle } from '@/lib/gameOutcomeView'
import type { ReviewLevel } from '@/lib/reviewStatusCore'

interface HistoryGame {
  id: string
  matchId: string
  champion: string
  opponentChampion: string | null
  role: string
  kills: number
  deaths: number
  assists: number
  duration: number
  win: boolean
  gameEndAt: string
  reviewStatus: string
  reviewLevel?: ReviewLevel
}

const WEEK = 7 * 86_400_000
/** The IPC sends reviewLevel; an older row without it: « reviewed » with no action is a partial review (reviewStatusCore). */
const levelOf = (g: HistoryGame): ReviewLevel => g.reviewLevel ?? (g.reviewStatus === 'reviewed' ? 'partial' : 'none')

/**
 * Revue UX (DECISIONS 11/12, « Revue s'ouvre sur À revoir »): the Revue entry lands here. The games waiting for a review
 * (the sidebar badge's count: reviewStatus « to_be_reviewed »), newest first, each with the 45 s micro-review one click
 * away; under them, the games reviewed lately fill the rest of the height (DECISIONS 11/12: no empty lower half) and
 * scroll inside; a strip with the week's count on top.
 */
export function ToReviewTab() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [games, setGames] = useState<HistoryGame[] | null>(null)
  useEffect(() => {
    let alive = true
    window.api.getGameHistory(40).then((rows) => { if (alive) setGames((rows ?? []) as HistoryGame[]) }).catch(() => { if (alive) setGames([]) })
    return () => { alive = false }
  }, [])
  const { todo, done, week } = useMemo(() => {
    const list = games ?? []
    const since = Date.now() - WEEK
    const thisWeek = list.filter((g) => Date.parse(g.gameEndAt) >= since)
    return {
      todo: list.filter((g) => g.reviewStatus === 'to_be_reviewed'),
      done: list.filter((g) => g.reviewStatus !== 'to_be_reviewed' && levelOf(g) !== 'none').slice(0, 30),
      week: { games: thisWeek.length, reviewed: thisWeek.filter((g) => levelOf(g) !== 'none').length },
    }
  }, [games])
  if (games == null) return <Loader2 className="m-4 h-5 w-5 animate-spin text-brand" aria-label={t('common.loading')} />
  const open = (g: HistoryGame) => navigate(`/review?gameId=${encodeURIComponent(g.id)}`)

  const row = (g: HistoryGame, pending: boolean) => {
    const o = outcomeOf(g)
    return (
      <li key={g.id} className="flex min-h-14 items-center gap-3 border-b border-rule/70 px-3 py-2 last:border-b-0" data-testid={pending ? 'to-review-row' : 'reviewed-row'}>
        <span className={cn('grid h-6 w-6 shrink-0 place-items-center rounded border text-[11px] font-bold', outcomeChip(o))} title={outcomeTitle(t, o)}>{outcomeShort(t, o)}</span>
        <ChampName id={g.champion} size={30} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink-hi">
            {championDisplayName(g.champion)}{g.opponentChampion ? <span className="font-normal text-ink-low"> {t('reviewHub.todo.vs', { champ: championDisplayName(g.opponentChampion) })}</span> : null}
          </span>
          <span className="block text-xs text-ink-low">{fmtDate(Date.parse(g.gameEndAt))} · {Math.round(g.duration / 60)} min</span>
        </span>
        <span className="w-20 shrink-0 text-right text-sm tabular-nums text-ink">{g.kills}/<span className="text-fatale">{g.deaths}</span>/{g.assists}</span>
        {pending
          ? <Button size="sm" className="shrink-0" onClick={() => open(g)}><Zap className="mr-1 h-3.5 w-3.5" aria-hidden />{t('reviewHub.todo.micro')}</Button>
          : (
            <>
              <span className={cn('w-20 shrink-0 text-right text-xs', levelOf(g) === 'complete' ? 'text-win' : 'text-ink-low')}>{t(`reviewHub.todo.level.${levelOf(g)}`)}</span>
              <Button size="sm" variant="outline" className="shrink-0" onClick={() => open(g)}>{t('reviewHub.todo.open')}</Button>
            </>
          )}
      </li>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="to-review-tab">
      <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1">
        <h2 className="t-section">{todo.length > 0 ? t('reviewHub.todo.title', { count: todo.length }) : t('reviewHub.todo.allDone')}</h2>
        <p className="text-sm text-ink-low">{t('reviewHub.todo.week', { reviewed: week.reviewed, games: week.games })}</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <section className="panel-surface flex max-h-[50%] shrink-0 flex-col rounded-lg border border-rule" aria-label={t('reviewHub.todo.pendingLabel')}>
          <p className="shrink-0 border-b border-rule px-3 py-2 text-[11px] uppercase tracking-wide text-ink-low">{t('reviewHub.todo.pendingLabel')}</p>
          {todo.length === 0
            ? <p className="p-3 text-sm text-ink-low">{t('reviewHub.todo.empty')}</p>
            : <ul className="relative min-h-0 flex-1 overflow-y-auto">{todo.map((g) => row(g, true))}</ul>}
        </section>
        <section className="panel-surface flex min-h-0 flex-1 flex-col rounded-lg border border-rule" aria-label={t('reviewHub.todo.doneLabel')}>
          <p className="shrink-0 border-b border-rule px-3 py-2 text-[11px] uppercase tracking-wide text-ink-low">{t('reviewHub.todo.doneLabel')}</p>
          {done.length === 0
            ? <p className="p-3 text-sm text-ink-low">{t('reviewHub.todo.noneDone')}</p>
            : <ul className="relative min-h-0 flex-1 overflow-y-auto">{done.map((g) => row(g, false))}</ul>}
        </section>
      </div>
    </div>
  )
}
