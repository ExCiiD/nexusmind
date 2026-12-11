import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { assignedLabels } from '@/components/Coaching/assignedLabel'
import type { FollowupPoint, FollowupSession } from '@/lib/teamFollowup'
import { advicePoints, dueLabel, nextVisibleAgenda } from '@/lib/dashboardCoachCore'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { History, MessageSquareQuote } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import { soloGameRank } from '@/components/Session/SoloPlayerSheet'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCollab } from '@/hooks/useCollab'
import { useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel } from '@/lib/fundamentals'
import { SEVERITY, severityLevelOf } from '@/lib/severity'
import type { MistakeOccurrence } from '@/lib/mistakeInsights'
import type { DevPlan } from '@/lib/devPlan'
import type { AssignedObjective } from '@/lib/collab'
import type { CloudMicroAnswer } from '@/lib/microReview/types'
import { cn } from '@/lib/utils'
import { outcomeFill, outcomeLong, outcomeOf, outcomeShort } from '@/lib/gameOutcomeView'
import { tagLabel } from '@/components/MicroReview/text'
import type { RecentGame } from './DashboardPage'

/*
 * Dashboard additions of 02/12 (user: « ajoute une section pour le remplir un peu », then « une petite section conseils
 * du coach si le joueur a une équipe »): the strip of the last games, and the staff's latest advice. Same Cendre et or
 * panels as the rest of the page (DashboardPage.css), no curve.
 */

function Panel({ title, icon, link, className, children }: { title: string; icon: ReactNode; link?: { to: string; text: string }; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn('dash-panel flex min-h-0 flex-col gap-2.5 px-[18px] py-3.5', className)}>
      <div className="dash-bh flex items-center gap-2">
        <h2 className="dash-title">{icon}{title}</h2>
        {link && <Link to={link.to} className="dash-link ml-auto">{link.text}</Link>}
      </div>
      {children}
    </section>
  )
}

const ago = (iso: string, lang: string): string => {
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60_000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: Math.abs(min) < 24 * 60 ? 'always' : 'auto', style: 'short' })
  if (Math.abs(min) < 60) return rtf.format(min, 'minute')
  if (Math.abs(min) < 24 * 60) return rtf.format(Math.round(min / 60), 'hour')
  return rtf.format(Math.round(min / 1440), 'day')
}

/** Riot queue ids → the short name players use (LoL jargon stays English, the rest via i18n). */
const QUEUE_KEY: Record<number, string> = { 420: 'solo', 440: 'flex', 400: 'normal', 430: 'normal', 490: 'normal', 450: 'aram', 1700: 'arena', 1710: 'arena', 0: 'custom' }
function queueKey(g: RecentGame): string | null {
  if (g.queueId != null && QUEUE_KEY[g.queueId]) return QUEUE_KEY[g.queueId]
  const q = (g.queueType ?? '').toLowerCase()
  return q.includes('flex') ? 'flex' : q.includes('solo') || q === 'ranked' ? 'solo' : q === 'aram' ? 'aram' : q === 'arena' ? 'arena' : null
}

type SessionRow = { id: string; games?: Array<{ id: string; gameEndAt: string }> }

/**
 * « Tes dernières parties »: the last 6 games as tiles (champion, V/D, K/D/A, queue, how long ago, the glyph of the
 * costliest mistake when there is one). A tile opens the game's solo sheet from Historique, or the game detail when the
 * game has no session.
 */
export function RecentGamesStrip({ games }: { games: RecentGame[] }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const shown = games.slice(0, 6)
  const mistakes = useCachedQuery<MistakeOccurrence[]>('dashboard:mistakes-30d', () => window.api.getMistakeOccurrences({ days: 30 })).data
  const sessions = useCachedQuery<SessionRow[]>('dashboard:sessions', async () => (window.api.listSessions ? await window.api.listSessions() : [])).data
  // The costliest mistake of each local game: the biggest gold loss, else the highest severity.
  const worst = useMemo(() => {
    const m = new Map<string, MistakeOccurrence>()
    for (const o of mistakes ?? []) {
      const cur = m.get(o.game.id)
      const cost = (x: MistakeOccurrence) => (x.gold != null ? -x.gold : 0) * 10 + x.severity
      if (!cur || cost(o) > cost(cur)) m.set(o.game.id, o)
    }
    return m
  }, [mistakes])
  const pathOf = (g: RecentGame): string => {
    if (g.localId && !g.offSession) {
      const s = (sessions ?? []).find((x) => x.games?.some((y) => y.id === g.localId))
      const rank = s?.games ? soloGameRank(s.games, g.localId) : 0
      if (s && rank > 0) return `/history/session/${encodeURIComponent(s.id)}/stats?game=${rank}`
    }
    return `/stats/${g.matchId}`
  }
  if (shown.length < 2) return null

  return (
    <Panel className="py-2.5" title={t('dashboard.v3.recent.title')} icon={<History className="h-4 w-4" aria-hidden />} link={{ to: '/history', text: t('dashboard.v3.recent.all') }}>
      {/* Audit v2 (07/12): from 1024 to 1279 px the strip is a tab under the last game, 412 px wide: 3 tiles a row
          (5 cut the K/D/A to « 6… »), on 2 rows. */}
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:max-xl:grid-cols-3 2xl:grid-cols-6">
        {shown.map((g, i) => {
          const w = g.localId ? worst.get(g.localId) : undefined
          const sev = w ? SEVERITY[severityLevelOf(w.severity)] : null
          const q = queueKey(g)
          const o = outcomeOf(g)
          return (
            <li key={g.matchId} className={cn('min-w-0', i === 5 && 'sm:hidden lg:max-xl:block 2xl:block')}>
              <button
                type="button"
                onClick={() => navigate(pathOf(g))}
                className={cn('dash-tile flex w-full min-w-0 items-center gap-2 rounded-md border bg-raised/60 px-2 py-1.5 text-left transition-colors hover:bg-raised',
                  o === 'win' ? 'border-win/45' : o === 'loss' ? 'border-fatale/45' : 'border-rule')}
                aria-label={t('dashboard.v3.recent.tile', { champion: g.champion, result: o === 'win' ? t('scoreBand.win') : o === 'loss' ? t('scoreBand.loss') : outcomeLong(t, o), kda: `${g.kills}/${g.deaths}/${g.assists}` })}
              >
                <span className="relative shrink-0">
                  <ChampName id={g.champion} size={30} className="rounded-md" />
                  <b className={cn('absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-sm text-[10px] font-extrabold text-ground', outcomeFill(o))} aria-hidden>
                    {o === 'win' ? t('teamSessions.winShort') : o === 'loss' ? t('teamSessions.lossShort') : outcomeShort(t, o)}
                  </b>
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-baseline justify-between gap-1">
                    <b className="dash-num truncate text-[15px] font-extrabold tabular-nums text-ink-hi">{g.kills}/<span className="text-fatale">{g.deaths}</span>/{g.assists}</b>
                    {sev && w && <span className="dash-num shrink-0 text-[13px] font-extrabold" style={{ color: sev.color }} title={tagLabel(t, w.tag.slug, w.tag.label)}>{sev.glyph}</span>}
                  </span>
                  <span className="block truncate text-[11px] text-ink-low">{[q && t(`dashboard.v3.recent.queue.${q}`), ago(g.gameEndAt, i18n.language)].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

interface Advice { key: string; text: string; who: string | null; at: string; to: string }

/**
 * « Conseils du coach ». Lot 19 (03/12, mock-up v2/45-joueur-dashboard-conseils): the team follow-up's points to work on
 * that the player can see (2, with their deadline) and the evening's agenda (« Ordre du jour de la séance de ce soir »,
 * Voir › Coaching › Équipe). Without any follow-up yet, the staff's latest advice as before (1–3): the coach's plan and
 * its last note (Mon plan), the objectives they assigned (Mon plan), their verdicts on the micro-reviews (Revue).
 * Without a team, or without anything, nothing is drawn.
 */
export function CoachAdviceBlock({ onAvailable }: { /** Tells whether the block has anything to show (the narrow dashboard's tab). */ onAvailable?: (has: boolean) => void } = {}) {
  const { t, i18n } = useTranslation()
  const { groups, nameOf } = useCollab()
  const all = useLocalizedFundamentalList()
  const ids = groups.map((g) => g.id).join(',')
  const [items, setItems] = useState<Advice[] | null>(null)
  const [follow, setFollow] = useState<{ points: FollowupPoint[]; agenda: { session: FollowupSession; today: boolean; count: number } | null } | null>(null)

  // Lot 19: the team follow-up of my groups (the RLS returns only what a player may see).
  useEffect(() => {
    if (!ids) { setFollow(null); return }
    let alive = true
    const api = window.api as typeof window.api & {
      followupOverview?: (g: string) => Promise<{ points: FollowupPoint[] }>
      followupSessions?: (g: string) => Promise<FollowupSession[]>
      followupAgendaGet?: (eventId: string) => Promise<{ items: unknown[] } | null>
    }
    if (!api.followupOverview) { setFollow({ points: [], agenda: null }); return }
    void Promise.all(ids.split(',').map(async (id) => {
      const [ov, sessions] = await Promise.all([api.followupOverview!(id).catch(() => null), api.followupSessions?.(id).catch(() => []) ?? []])
      return { points: ov?.points ?? [], sessions: sessions ?? [] }
    })).then(async (byGroup) => {
      const points = advicePoints(byGroup.flatMap((g) => g.points))
      const next = nextVisibleAgenda(byGroup.flatMap((g) => g.sessions))
      const agenda = next ? await api.followupAgendaGet?.(next.session.eventId).catch(() => null) : null
      if (alive) setFollow({ points, agenda: next && agenda ? { ...next, count: agenda.items.length } : null })
    })
    return () => { alive = false }
  }, [ids])

  useEffect(() => {
    if (!ids) { setItems(null); return }
    let alive = true
    const api = window.api
    void Promise.all([
      Promise.all(ids.split(',').map((id) => api.devPlanGetMine?.(id).catch(() => null) ?? null)),
      (api.collabListAssignments?.(undefined, true).catch(() => []) ?? Promise.resolve([])) as Promise<AssignedObjective[]>,
      (api.microReviewCloudMyVerdicts?.().catch(() => []) ?? Promise.resolve([])) as Promise<CloudMicroAnswer[]>,
    ]).then(([plans, assigned, answers]) => {
      if (!alive) return
      const out: Advice[] = []
      for (const plan of (plans ?? []).filter((p): p is DevPlan => !!p)) {
        const author = plan.createdByName || (plan.createdBy ? nameOf(plan.createdBy) : null)
        const axis = plan.axes.find((a) => a.status === 'active')
        if (axis) out.push({ key: `axis-${axis.id}`, text: t('dashboard.v3.coach.axis', { axis: findFundamentalLabel(axis.fundamentalId, all), target: axis.targetText }), who: author, at: axis.updatedAt, to: '/plan' })
        const note = [...plan.checkins].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
        if (note?.note) out.push({ key: `note-${note.id}`, text: note.note, who: note.createdBy ? nameOf(note.createdBy) : author, at: note.createdAt, to: '/plan' })
      }
      for (const a of assigned ?? []) {
        // 03/12: an objective the coach wrote (id 'custom') shows its own text (assignedLabels), not a fundamental's label.
        const label = (id: string) => findFundamentalLabel(id, all)
        const what = [...assignedLabels({ objectiveIds: a.objectiveIds ?? [], customLabel: a.customLabel ?? null }, label), ...(a.kpiIds ?? []).map(label)].join(', ')
        out.push({ key: `goal-${a.id}`, text: a.note ? `${what ? `${what} : ` : ''}${a.note}` : t('dashboard.v3.coach.goal', { what }), who: a.assignedBy ? nameOf(a.assignedBy) : null, at: a.createdAt, to: '/plan' })
      }
      for (const ans of answers ?? []) {
        for (const v of ans.verdicts) {
          out.push({ key: `verdict-${v.id}`, text: v.note || t(`dashboard.v3.coach.verdict.${v.status}`), who: v.coachId ? nameOf(v.coachId) : null, at: v.createdAt, to: '/review' })
        }
      }
      setItems(out.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)).slice(0, 3))
    })
    return () => { alive = false }
  }, [ids]) // eslint-disable-line react-hooks/exhaustive-deps -- labels and names are read once per load

  const hasFollow = !!follow && (follow.points.length > 0 || !!follow.agenda)
  const has = !!ids && (hasFollow || (!!items && items.length > 0))
  useEffect(() => { onAvailable?.(has) }, [has, onAvailable])
  if (!ids) return null
  if (follow && hasFollow) {
    const day = follow.agenda && !follow.agenda.today ? new Date(follow.agenda.session.startsAt).toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'short' }) : null
    return (
      <Panel title={t('dashboard.v3.coach.title')} icon={<MessageSquareQuote className="h-4 w-4" aria-hidden />} link={{ to: '/coaching?tab=team', text: t('dashboard.v3.coach.crumb') }}>
        <ul className="divide-y divide-[color:var(--rule)]">
          {follow.points.map((p) => (
            <li key={p.id} className="flex min-h-[30px] items-baseline gap-3 py-1.5">
              <Link to="/coaching?tab=team" className="line-clamp-2 min-w-0 flex-1 text-[13.5px] font-semibold leading-snug text-ink-hi hover:underline">{p.title}</Link>
              {p.dueOn && <span className="shrink-0 text-[12px] tabular-nums text-ink-low">{t('dashboard.v3.coach.dueBefore', { date: dueLabel(p.dueOn) })}</span>}
            </li>
          ))}
          {follow.agenda && (
            <li className="flex min-h-[34px] items-center gap-3 py-1">
              <span className="min-w-0 flex-1 text-[13.5px] text-ink">
                {follow.agenda.today ? t('dashboard.v3.coach.agendaTonight', { count: follow.agenda.count }) : t('dashboard.v3.coach.agendaNext', { count: follow.agenda.count, day })}
              </span>
              <Link to="/coaching?tab=team" className="dash-secondary shrink-0 rounded-md border border-[var(--series-gold)] px-2.5 py-1 text-[12.5px] font-semibold text-ink-hi">{t('dashboard.v3.coach.see')}</Link>
            </li>
          )}
        </ul>
        {/* Audit v2 (07/12): without an agenda the points left the card half empty; its action sits at the bottom like
            the other cards of the row (« Continuer la session », « Je serai là »). */}
        {!follow.agenda && (
          <Link to="/coaching?tab=team" className="dash-secondary mt-auto self-start">{t('dashboard.v3.coach.seeFollowup')}</Link>
        )}
      </Panel>
    )
  }
  if (!items || items.length === 0) return null
  return (
    <Panel title={t('dashboard.v3.coach.title')} icon={<MessageSquareQuote className="h-4 w-4" aria-hidden />} link={{ to: '/plan', text: t('dashboard.v3.goal.plan') }}>
      <ul className="space-y-2">
        {items.map((a) => (
          <li key={a.key} className="min-w-0">
            <Link to={a.to} className="group block">
              <p className="line-clamp-1 text-[13.5px] 2xl:line-clamp-2 leading-snug text-ink-hi group-hover:underline">{a.text}</p>
              <p className="text-[11.5px] text-ink-low">{[a.who, ago(a.at, i18n.language)].filter(Boolean).join(' · ')}</p>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
