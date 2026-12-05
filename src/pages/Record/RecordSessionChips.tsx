/**
 * 05/12 (user): next to the matchup of a recording, the session its game belongs to: its team session(s) when it is
 * in one, else its solo session, with the game's number (« Session solo du 3 déc. · game 2/4 », « Scrim du 3 déc. · game 1/3 »).
 * Each opens its session. Desktop only (the local solo session); nothing while it loads or when the game is in none.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Layers, Users } from 'lucide-react'
import type { RecordingSessionContext } from '@/lib/recordingSessionContext'

const chip = 'inline-flex items-center gap-1.5 rounded-md border border-rule px-2 py-1 text-[12.5px] text-ink hover:border-rule-strong hover:text-ink-hi'

export function RecordSessionChips({ gameId }: { gameId: string | null }) {
  const { t, i18n } = useTranslation()
  const [ctx, setCtx] = useState<RecordingSessionContext | null>(null)
  useEffect(() => {
    setCtx(null)
    const get = window.api.recordingSessionContext
    if (!gameId || !get) return
    let alive = true
    get(gameId).then((c) => { if (alive) setCtx(c) }).catch(() => {})
    return () => { alive = false }
  }, [gameId])
  if (!ctx || (!ctx.solo && ctx.team.length === 0)) return null
  // 05/12 (user: « ça appartient soit à une session solo soit une session d'équipe, pas les 2 »): a game of a team
  // session is shown under it alone, never also under the solo session it was recorded in.
  const solo = ctx.team.length > 0 ? null : ctx.solo
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : '')
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="record-sessions">
      {solo && (
        <Link to={`/history/session/${encodeURIComponent(solo.sessionId)}/stats`} className={chip} title={t('recordPlayer.sessions.openSolo')}>
          <Layers className="h-3.5 w-3.5 text-brand" />
          {t('recordPlayer.sessions.solo', { date: day(solo.date) })}
          <span className="font-mono text-ink-low">{t('recordPlayer.sessions.game', { n: solo.gameNumber, total: solo.games })}</span>
        </Link>
      )}
      {ctx.team.map((s) => (
        <Link key={s.sessionId} to={`/team-sessions/${encodeURIComponent(s.sessionId)}`} className={chip} title={t('recordPlayer.sessions.openTeam')}>
          <Users className="h-3.5 w-3.5 text-brand" />
          {s.title?.trim() || t('recordPlayer.sessions.team')} · {day(s.date)}
          <span className="font-mono text-ink-low">{t('recordPlayer.sessions.game', { n: s.gameNumber, total: s.games })}</span>
        </Link>
      ))}
    </span>
  )
}
