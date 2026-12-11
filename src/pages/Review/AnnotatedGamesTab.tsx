import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, GraduationCap, Loader2, MessageSquareText, Users } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import { EmptyState } from '@/components/ui/data-state'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCollab } from '@/hooks/useCollab'
import { useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel, findKpiLabel } from '@/lib/fundamentals'
import { fmtDate } from '@/lib/format'
import { SEVERITY, severityLevelOf } from '@/lib/severity'
import type { MistakeOccurrence } from '@/lib/mistakeInsights'
import type { CloudMicroAnswer } from '@/lib/microReview/types'
import type { TeamSessionHistoryPage } from '@/lib/teamSessionHistory'
import type { TeamSessionReview } from '@/lib/teamSessionReviews'
import { cn } from '@/lib/utils'
import { outcomeOf } from '@/lib/gameOutcomeView'

/** 11/12: the V / D of a game with a result; null (no chip) for a remake or a custom Riot never returned (gameResult.ts). */
const knownWin = (g: { matchId?: string | null; duration?: number | null; win?: boolean | null }): boolean | null => {
  const o = outcomeOf(g)
  return o === 'win' ? true : o === 'loss' ? false : null
}
import { tagLabel } from '@/components/MicroReview/text'
import { detectedNoteKey, localizeDetectedNote, type Translate } from '@/lib/detectedMistakeNote'
import { DeleteNoteButton } from '@/components/TeamSession/TranscriptActions'
import { FramedTabs } from '@/components/ui/framed-tabs'

/*
 * Revue › « Parties annotées » (02/12, user: « une liste des games qui ont été annotées, celles annotées par le coach en
 * session de team également, survoler les annotations rapidement sans partir sur la review détaillée, en déroulant »).
 * The landing tab of Revue. Read-only: every line comes from data the app already keeps (no new table):
 * - mine: the review of a game (timeline notes I wrote, free text, KPI notes), the notes on my tagged mistakes;
 * - the coach's: their verdicts on my micro-reviews, and the per-game reviews of our team sessions (summary).
 * A row unfolds in place; « Ouvrir la review » goes to the detailed review.
 */

type Kind = 'note' | 'free' | 'kpi' | 'mistake' | 'verdict' | 'team'
/** How one of my notes is deleted (02/12, « il faut pouvoir supprimer les notes »): a part of the game's review, or the note of
 *  a tagged mistake (every saved copy of it: the rows doubled by the detector race share one line). */
type ReviewTarget = { kind: 'timeline'; index: number } | { kind: 'kpi'; id: string } | { kind: 'free' }
type Deletion = { kind: 'review'; gameId: string; target: ReviewTarget } | { kind: 'mistake'; ids: string[] }
interface Annotation { key: string; kind: Kind; time?: string; text: string; author?: string | null; coach: boolean; glyph?: { text: string; color: string }; del?: Deletion }
interface AnnotatedGame {
  key: string
  at: string
  champion: string | null
  win: boolean | null
  kda: string | null
  title: string | null
  href: string | null
  team: boolean
  notes: Annotation[]
}

const HISTORY_LIMIT = 150
const TEAM_SESSIONS = 12
const parse = <T,>(raw: unknown, fallback: T): T => { if (typeof raw !== 'string') return (raw as T) ?? fallback; try { return JSON.parse(raw) as T } catch { return fallback } }
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
/** "17:19" → 1039 s; a line without a game time sorts after the timed ones. */
const secOf = (time?: string) => { const m = time?.match(/^(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity }

/** Mine: local games with a written review, plus the notes on my tagged mistakes. */
async function loadMine(): Promise<{ games: any[]; mistakes: MistakeOccurrence[] }> {
  const [games, mistakes] = await Promise.all([
    window.api.getGameHistory(HISTORY_LIMIT).catch(() => [] as any[]),
    window.api.getMistakeOccurrences({ days: 365 }).catch(() => [] as MistakeOccurrence[]),
  ])
  return { games: games ?? [], mistakes: mistakes ?? [] }
}

/** The staff's: verdicts on my micro-reviews, and the per-game reviews of my groups' latest team sessions. */
async function loadCoach(groupIds: string[]): Promise<{ verdicts: CloudMicroAnswer[]; team: Array<{ review: TeamSessionReview; session: TeamSessionHistoryPage['sessions'][number] }> }> {
  const api = window.api as any
  const verdicts: CloudMicroAnswer[] = (await api.microReviewCloudMyVerdicts?.().catch(() => [])) ?? []
  const team: Array<{ review: TeamSessionReview; session: TeamSessionHistoryPage['sessions'][number] }> = []
  if (api.teamSessionHistoryList && api.teamSessionReviewsListForSession) {
    const pages: Array<TeamSessionHistoryPage | null> = await Promise.all(groupIds.map((g) => api.teamSessionHistoryList(g, { kind: 'all', period: 'season', limit: TEAM_SESSIONS }).catch(() => null)))
    const sessions = pages.flatMap((p) => p?.sessions ?? []).slice(0, TEAM_SESSIONS * 2)
    const lists: TeamSessionReview[][] = await Promise.all(sessions.map((s) => api.teamSessionReviewsListForSession(s.sessionId).catch(() => [])))
    sessions.forEach((s, i) => {
      for (const r of lists[i] ?? []) if (r.gameId && (r.summary || r.transcript)) team.push({ review: r, session: s })
    })
  }
  return { verdicts, team }
}

export function AnnotatedGamesTab() {
  const { t } = useTranslation()
  const all = useLocalizedFundamentalList()
  const { groups, nameOf } = useCollab()
  const groupIds = groups.map((g) => g.id)
  const mine = useCachedQuery('review:annotated:mine', loadMine)
  const coach = useCachedQuery(groupIds.length ? `review:annotated:coach:${groupIds.join(',')}` : 'review:annotated:coach:none', () => loadCoach(groupIds))
  const [filter, setFilter] = useState<'all' | 'mine' | 'coach'>('all')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const canDelete = !!window.api.deleteReviewNote && !!window.api.clearMistakeNote
  const deleteNote = async (d: Deletion) => {
    if (d.kind === 'review') await window.api.deleteReviewNote!(d.gameId, d.target)
    else for (const id of d.ids) await window.api.clearMistakeNote!(id)
    await mine.reload()
  }

  const games = useMemo<AnnotatedGame[]>(() => {
    const byKey = new Map<string, AnnotatedGame>()
    const byMatch = new Map<string, string>()
    // 1. My reviews.
    for (const g of mine.data?.games ?? []) {
      const notes: Annotation[] = []
      const r = g.review
      if (r) {
        for (const [i, n] of parse<Array<{ time: string; note: string; auto?: boolean }>>(r.timelineNotes, []).entries()) {
          if (n?.note?.trim() && !n.auto) notes.push({ key: `n${i}`, kind: 'note', time: n.time, text: n.note.trim(), coach: false, del: { kind: 'review', gameId: g.id, target: { kind: 'timeline', index: i } } })
        }
        for (const [id, text] of Object.entries(parse<Record<string, string>>(r.kpiNotes, {}))) {
          if (text?.trim()) notes.push({ key: `k-${id}`, kind: 'kpi', text: `${findKpiLabel(id, all) || findFundamentalLabel(id, all) || id} : ${text.trim()}`, coach: false, del: { kind: 'review', gameId: g.id, target: { kind: 'kpi', id } } })
        }
        if (r.freeText?.trim()) notes.push({ key: 'free', kind: 'free', text: r.freeText.trim(), coach: false, del: { kind: 'review', gameId: g.id, target: { kind: 'free' } } })
      }
      const key = `g-${g.id}`
      byKey.set(key, { key, at: g.gameEndAt, champion: g.champion, win: g.win == null ? null : knownWin(g), kda: g.kills != null ? `${g.kills}/${g.deaths}/${g.assists}` : null, title: null, href: `/review?gameId=${g.id}`, team: false, notes })
      if (g.matchId) byMatch.set(g.matchId, key)
    }
    // 2. Notes on my tagged mistakes (same local game). The tag and the detector's reason in the UI's language, as in the
    // Labo d'erreurs (Chief 02/12: « les annotations ne se traduisent pas »). One line per tag and game time: the
    // detector could save a mistake twice when two runs raced (fixed at the source in mistakeAutoDetect.ts, 02/12);
    // the rows already doubled are shown once.
    const seenMistakes = new Map<string, string[]>()
    for (const o of mine.data?.mistakes ?? []) {
      if (!o.note?.trim()) continue
      // 03/12 (user): only what the player wrote. A mistake Ascend detected counts only once the player replaced the
      // detector's text with their own words.
      if (o.autoDetected && detectedNoteKey(o.note)) continue
      const once = `${o.game.id}|${o.tag.id}|${o.gameTimeSec}`
      const copies = seenMistakes.get(once)
      if (copies) { copies.push(o.id); continue }
      const ids = [o.id]
      seenMistakes.set(once, ids)
      const key = `g-${o.game.id}`
      let entry = byKey.get(key)
      if (!entry) { entry = { key, at: o.game.gameEndAt, champion: o.game.champion, win: knownWin(o.game), kda: null, title: null, href: `/review?gameId=${o.game.id}`, team: false, notes: [] }; byKey.set(key, entry) }
      const sev = SEVERITY[severityLevelOf(o.severity)]
      entry.notes.push({ key: `m-${o.id}`, kind: 'mistake', time: clock(o.gameTimeSec), text: `${tagLabel(t, o.tag.slug, o.tag.label)} : ${localizeDetectedNote(o.note.trim(), t as Translate)}`, coach: false, glyph: { text: sev.glyph, color: sev.color }, del: { kind: 'mistake', ids } })
    }
    // 3. The coach's verdicts on my micro-reviews.
    for (const a of coach.data?.verdicts ?? []) {
      const key = (a.matchId && byMatch.get(a.matchId)) || `mr-${a.matchId ?? a.id}`
      let entry = byKey.get(key)
      if (!entry) { entry = { key, at: a.createdAt, champion: a.champion, win: null, kda: null, title: null, href: null, team: false, notes: [] }; byKey.set(key, entry) }
      for (const v of a.verdicts) {
        entry.notes.push({ key: `v-${v.id}`, kind: 'verdict', time: clock(a.gameTimeSec), text: v.note?.trim() || t(`reviewHub.verdict.${v.status}`), author: v.coachId ? nameOf(v.coachId) : null, coach: true })
      }
    }
    // 4. The team sessions' per-game reviews (written by the staff).
    for (const { review, session } of coach.data?.team ?? []) {
      const key = `ts-${review.id}`
      const index = session.games.findIndex((x) => x.gameId === review.gameId) + 1
      byKey.set(key, {
        key, at: review.updatedAt, champion: null, win: session.games.find((x) => x.gameId === review.gameId)?.win ?? null, kda: null,
        title: [session.opponent ? t('reviewHub.vs', { name: session.opponent }) : session.title, index > 0 ? t('reviewHub.gameN', { n: index }) : null].filter(Boolean).join(' · '),
        href: `/team-sessions/${encodeURIComponent(session.sessionId)}`, team: true,
        notes: [{ key: 'sum', kind: 'team', text: (review.summary || review.transcript || '').trim(), author: review.recordedBy ? nameOf(review.recordedBy) : null, coach: true }],
      })
    }
    // Each game's lines in game-time order (5:30 → 27:05), the untimed ones (free text, KPI notes) after.
    for (const g of byKey.values()) g.notes.sort((a, b) => { const x = secOf(a.time), y = secOf(b.time); return x === y ? 0 : x < y ? -1 : 1 })
    return [...byKey.values()]
      .filter((g) => g.notes.length > 0)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  }, [mine.data, coach.data, all, nameOf, t])

  const shown = games
    .map((g) => ({ ...g, notes: filter === 'all' ? g.notes : g.notes.filter((n) => (filter === 'coach' ? n.coach : !n.coach)) }))
    .filter((g) => g.notes.length > 0)
  const coachCount = games.filter((g) => g.notes.some((n) => n.coach)).length
  // Audit v2 (07/12): a short list (≤ 3 games) opens unfolded, so its annotations are read at once instead of one or two
  // lines above an empty page. The first click hands the folding over to the player.
  const [touched, setTouched] = useState(false)
  const autoOpen = !touched && shown.length <= 3
  const isOpenKey = (key: string) => autoOpen || open.has(key)
  const allOpen = shown.length > 0 && shown.every((g) => isOpenKey(g.key))
  const toggle = (key: string) => {
    const base = autoOpen ? new Set(shown.map((g) => g.key)) : open
    const n = new Set(base); if (n.has(key)) n.delete(key); else n.add(key)
    setTouched(true); setOpen(n)
  }
  useEffect(() => { setOpen(new Set()); setTouched(false) }, [filter])

  if (mine.data === undefined && !mine.error) return <p className="flex items-center gap-2 py-10 text-sm text-ink-low" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('reviewHub.loading')}</p>

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* DECISIONS 10/12 « Onglets »: the shared framed tabs, not pills. */}
        <FramedTabs role="radiogroup" label={t('reviewHub.filter')} value={filter} onChange={setFilter}
          items={[
            { id: 'all' as const, label: t('reviewHub.all', { count: games.length }) },
            { id: 'mine' as const, label: t('reviewHub.mine') },
            { id: 'coach' as const, label: t('reviewHub.coach', { count: coachCount }) },
          ]} />
        {coach.loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-low" aria-label={t('reviewHub.loadingCoach')} />}
        {shown.length > 0 && (
          <button type="button" className="ml-auto text-[13px] font-medium text-ink hover:text-ink-hi hover:underline" onClick={() => { setTouched(true); setOpen(allOpen ? new Set() : new Set(shown.map((g) => g.key))) }}>
            {allOpen ? t('reviewHub.collapseAll') : t('reviewHub.expandAll')}
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={MessageSquareText} art="empty-moments" title={t(filter === 'coach' ? 'reviewHub.emptyCoach' : 'reviewHub.empty')} description={t('reviewHub.emptyDesc')} />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-rule">
          {shown.map((g) => {
            const isOpen = isOpenKey(g.key)
            const coachN = g.notes.filter((n) => n.coach).length
            const first = g.notes[0]
            return (
              <li key={g.key} className="border-b border-rule last:border-b-0">
                <button type="button" aria-expanded={isOpen} onClick={() => toggle(g.key)}
                  className="grid w-full grid-cols-[18px_34px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-raised">
                  {isOpen ? <ChevronDown className="h-4 w-4 text-ink-low" aria-hidden /> : <ChevronRight className="h-4 w-4 text-ink-low" aria-hidden />}
                  {g.champion ? <ChampName id={g.champion} size={30} className="rounded-md" /> : <span className="grid h-[30px] w-[30px] place-items-center rounded-md border border-rule"><Users className="h-4 w-4 text-ink-low" aria-hidden /></span>}
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      {g.win != null && <b className={cn('text-[12px] font-bold', g.win ? 'text-win' : 'text-fatale')}>{g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</b>}
                      <span className="text-[14px] font-semibold text-ink-hi">{g.title ?? g.kda ?? ''}</span>
                      <span className="text-[12px] text-ink-low">{fmtDate(g.at, { day: 'numeric', month: 'short' })}{g.team && ` · ${t('reviewHub.teamSession')}`}</span>
                    </span>
                    {/* The first annotation as a preview line: skimming the list is often enough. */}
                    {!isOpen && first && <span className="block truncate text-[12.5px] text-ink-low">{first.time && <span className="tabular-nums">{first.time} · </span>}{first.text}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-[12px] text-ink-low">
                    <span>{t('reviewHub.count', { count: g.notes.length })}</span>
                    {coachN > 0 && <span className="inline-flex items-center gap-1 rounded-full border border-[var(--series-gold)] px-2 py-0.5 text-[11px] font-semibold text-ink-hi"><GraduationCap className="h-3 w-3" aria-hidden />{t('reviewHub.coachBadge', { count: coachN })}</span>}
                  </span>
                </button>
                {isOpen && (
                  <div className="space-y-1.5 bg-[color-mix(in_srgb,var(--raised)_45%,transparent)] px-3 pb-3 pl-[67px] pt-1">
                    <ul className="space-y-1">
                      {g.notes.map((n) => (
                        <li key={n.key} className="group grid grid-cols-[44px_minmax(0,1fr)_24px] items-start gap-2 text-[13px] leading-snug">
                          <span className="tabular-nums text-ink-low">{n.time ?? ''}</span>
                          <span className="min-w-0">
                            {n.glyph && <b className="mr-1.5 font-extrabold" style={{ color: n.glyph.color }} aria-hidden>{n.glyph.text}</b>}
                            {n.coach && <b className="mr-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--series-gold)]">{n.author || t('reviewHub.coachShort')}</b>}
                            {!n.coach && n.kind !== 'note' && n.kind !== 'mistake' && <span className="mr-1.5 text-[11px] text-ink-low">{t(`reviewHub.kind.${n.kind}`)}</span>}
                            <span className="whitespace-pre-line text-ink">{n.text}</span>
                          </span>
                          {canDelete && n.del ? (
                            <DeleteNoteButton what={t(`notesDelete.kind.${n.kind}`)} onDelete={() => deleteNote(n.del!)} className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100" />
                          ) : <span aria-hidden />}
                        </li>
                      ))}
                    </ul>
                    {g.href && <Link to={g.href} className="inline-block text-[13px] font-medium text-ink-hi hover:underline">{g.team ? t('reviewHub.openTeam') : t('reviewHub.open')}</Link>}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-ink-low">{t('reviewHub.note')}</p>
    </div>
  )
}
