import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import { useCollab } from '@/hooks/useCollab'
import { useMinWidth } from '@/hooks/useMinWidth'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import type { ReviewComment } from '@/lib/collab'
import { useNextScrim } from '@/components/team/NextScrimBand'
import { cn } from '@/lib/utils'
import type { TeamHome } from '@/lib/teamHomeData'
import { ResultPills } from '@/components/team/LobbyForm'
import { SeverityGlyph } from '@/components/ui/severity-glyph'
import { listUpcomingScrims, type Scrim } from '../scrims'

interface Todo { key: string; text: string; tone: 'grave' | 'ink'; action: string; to: string }

/**
 * The web home, refonte v2 lot 6 (v2/29-web-coque-accueil.png): « Bonsoir, ExCiiD » with the team and its next match,
 * then « À faire » (who hasn't answered for the next match, the coach's new comments, the draft to prepare), « Cette
 * semaine » (the next scrims), and on the right the goals the coach assigned. Every block of the previous home stays:
 * the coach's comments, the next scrims, the assigned objectives.
 */
export function HomePage() {
  const { t, i18n } = useTranslation()
  const { groups, nameOf, myUserId } = useCollab()
  const [comments, setComments] = useState<ReviewComment[]>([])
  const [scrims, setScrims] = useState<Scrim[]>([])
  const team = groups.find((g) => g.kind === 'team') ?? groups[0] ?? null
  const next = useNextScrim(team?.id)
  const wideHome = useMinWidth(1280)
  // v2/29: the team's form over its last 10 games together and its costliest recurring mistake (contract § 7).
  const [home, setHome] = useState<TeamHome | null>(null)
  useEffect(() => {
    setHome(null)
    const get = window.api.teamHomeGet
    if (!team?.id || typeof get !== 'function') return
    let alive = true
    get(team.id).then((h) => { if (alive) setHome(h) }).catch(() => { if (alive) setHome(null) })
    return () => { alive = false }
  }, [team?.id])

  const loadComments = useCallback(() => {
    window.api.collabMyOpenComments().then((c) => setComments(c ?? [])).catch(() => setComments([]))
  }, [])
  useEffect(() => { loadComments() }, [loadComments])
  const groupIds = groups.map((g) => g.id).join(',')
  const loadScrims = useCallback(() => {
    // The next planned scrims of the week, filtered by the server (from 3 h before now), instead of loading them all (WSC-08).
    listUpcomingScrims(groupIds ? groupIds.split(',') : [], 6)
      .then(setScrims)
      .catch(() => setScrims([]))
  }, [groupIds])
  useEffect(() => { loadScrims() }, [loadScrims])
  // 29/11: a coach's new comment, a scrim planned by another member (Realtime), the tab coming back, or 2 min while
  // Realtime is down.
  useSharedDataRefresh(['coaching'], loadComments)
  useSharedDataRefresh(['calendar'], loadScrims)

  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? ''
  const hour = new Date().getHours()
  const greeting = t(hour >= 18 || hour < 5 ? 'webV2.home.evening' : 'webV2.home.day', { name: myUserId ? nameOf(myUserId) : '' })
  const weekday = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { weekday: 'long' })
  const nextLine = next
    ? t('webV2.home.nextLine', { team: team?.name ?? '', when: `${new Date(next.event.startsAt).toLocaleDateString(i18n.language, { weekday: 'short' })} ${new Date(next.event.startsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}`, opponent: next.event.opponentName ?? next.event.title })
    : team?.name ?? ''

  const todos: Todo[] = [
    ...(next?.players.filter((p) => p.state === 'unknown').map((p): Todo => ({
      key: `dispo-${p.userId}`, text: t('webV2.home.noAnswer', { name: p.displayName, day: weekday(next.event.startsAt) }), tone: 'grave', action: t('webV2.home.seeDispos'), to: '/planning',
    })) ?? []),
    ...comments.slice(0, 5).map((c): Todo => ({
      key: `c-${c.id}`, text: t('webV2.home.comment', { coach: nameOf(c.authorId), body: c.body }), tone: 'ink', action: t('webV2.home.open'), to: `/reviews?review=${encodeURIComponent(c.reviewId)}`,
    })),
    ...(next ? [{ key: 'prep', text: t('webV2.home.prep', { opponent: next.event.opponentName ?? next.event.title }), tone: 'ink' as const, action: t('webV2.home.prepare'), to: `/team-session/${next.event.id}` }] : []),
  ]

  // Contre-audit (10/12): under 1280 px the 300 px right column cannot hold the coach's objectives under the team's form
  // and costliest mistake (the page scrolled 89 px at 1024): they move under « Cette semaine », where the room is.
  const objectivesLeft = !wideHome && !!home && (home.form.games > 0 || !!home.costliestMistake)

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,1fr)_300px] xl:gap-x-12 xl:grid-cols-[minmax(0,1fr)_360px]" data-testid="web-home">
      <div className="min-w-0 space-y-10">
        <header>
          <h1 className="t-page">{greeting}</h1>
          {nextLine && <p className="mt-1 text-sm text-ink">{nextLine}</p>}
        </header>

        <section aria-labelledby="home-todo">
          <h2 id="home-todo" className="t-panel">{t('webV2.home.todo')}</h2>
          {todos.length === 0 ? (
            <p className="mt-3 text-sm text-ink">{t('web.home.noFeedback')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {todos.map((x) => (
                <li key={x.key} className="flex min-h-11 items-center gap-3 py-2">
                  <span aria-hidden className={cn('h-2 w-2 shrink-0 rounded-full', x.tone === 'grave' ? 'bg-grave' : 'bg-ink-low')} />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink-hi">{x.text}</span>
                  <Link to={x.to} className="flex min-h-10 shrink-0 items-center text-[13px] font-semibold text-brand underline-offset-4 hover:underline">{x.action}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="home-week">
          <h2 id="home-week" className="t-panel">{t('webV2.home.week')}</h2>
          {scrims.length === 0 ? (
            <p className="mt-3 text-sm text-ink">{t('web.home.noScrims')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {scrims.map((s) => {
                const d = new Date(s.scheduledAt)
                return (
                  <li key={s.id}>
                    <Link to={`/scrims?scrim=${s.id}`} className="flex min-h-11 items-center gap-4 py-2 hover:bg-raised">
                      <span className="w-16 shrink-0 text-[13px] font-medium text-ink-low">{d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })}</span>
                      <span className="w-12 shrink-0 text-[13px] font-semibold tabular-nums text-ink-hi">{d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-hi">
                        {s.title}{s.opponent ? ` · ${s.opponent}` : ''}{s.boFormat ? ` · ${s.boFormat.replace(/^bo/i, 'Bo')}` : ''}
                        {groups.length > 1 && <span className="text-ink-low"> · {groupName(s.groupId)}</span>}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        {objectivesLeft && <AssignedObjectivesCard />}
      </div>

      <aside className="min-w-0 space-y-8 lg:border-l lg:border-rule lg:pl-8">
        {home && home.form.games > 0 && (
          <section aria-labelledby="home-form" data-testid="home-team-form">
            <h2 id="home-form" className="t-panel">{t('webV2.home.form')}</h2>
            <p className="mt-3 font-condensed text-[32px] font-extrabold leading-none tabular-nums text-ink-hi">
              {home.form.wins} {t('teamV2.form.w')} · {home.form.losses} {t('teamV2.form.l')}
            </p>
            <p className="mt-2 text-[13px] font-medium text-ink">{t('webV2.home.formOver', { count: home.form.games })}</p>
            <ResultPills results={home.form.lastResults} className="mt-3" />
          </section>
        )}
        {home?.costliestMistake && (
          <section aria-labelledby="home-mistake" className="border-t border-rule pt-6" data-testid="home-costliest">
            <h2 id="home-mistake" className="t-panel">{t('webV2.home.costliest')}</h2>
            <p className="mt-3 flex items-baseline gap-2 text-[15px] font-semibold text-fatale">
              <SeverityGlyph level="fatale" size={15} />{home.costliestMistake.label}
            </p>
            <p className="mt-1 text-[13px] font-medium text-ink">
              {t('webV2.home.costliestTimes', { count: home.costliestMistake.gamesWith, games: home.costliestMistake.games })}
              {home.costliestMistake.rankedBy === 'gold' && home.costliestMistake.avgGold != null && ` · ${t('webV2.home.costliestGold', { gold: home.costliestMistake.avgGold.toLocaleString(i18n.language) })}`}
            </p>
            {home.coverage.playersRead < home.coverage.players && (
              <p className="mt-1 text-xs font-medium text-ink-low">{t('webV2.home.coverage', { read: home.coverage.playersRead, total: home.coverage.players })}</p>
            )}
            <Link to="/team-stats" className="mt-3 inline-flex min-h-10 items-center text-[13px] font-semibold text-brand underline-offset-4 hover:underline">{t('webV2.home.seeTeamStats')}</Link>
          </section>
        )}
        {!objectivesLeft && (
          <div className={cn(home && (home.form.games > 0 || home.costliestMistake) && 'border-t border-rule pt-6')}>
            <AssignedObjectivesCard />
          </div>
        )}
      </aside>
    </div>
  )
}
