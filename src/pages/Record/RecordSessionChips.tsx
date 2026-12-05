/**
 * 05/12 (user): next to the matchup of a recording, the sessions its game belongs to: the solo session and the team
 * session(s), each with the game's number (« Session solo du 3 déc. · game 2/4 », « Scrim du 3 déc. · game 1/3 »).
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
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : '')
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="record-sessions">
      {ctx.solo && (
        <Link to={`/history/session/${encodeURIComponent(ctx.solo.sessionId)}/stats`} className={chip} title={t('recordPlayer.sessions.openSolo')}>
          <Layers className="h-3.5 w-3.5 text-brand" />
          {t('recordPlayer.sessions.solo', { date: day(ctx.solo.date) })}
          <span className="font-mono text-ink-low">{t('recordPlayer.sessions.game', { n: ctx.solo.gameNumber, total: ctx.solo.games })}</span>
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
