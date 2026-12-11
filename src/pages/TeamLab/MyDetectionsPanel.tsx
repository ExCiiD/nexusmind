/**
 * 11/12/2026 · Team Lab, the whole roster (DECISIONS 10/12, migration 20261211120000): the mistakes a teammate's app
 * detected for me. I correct a line's severity, dismiss it (« Pas une erreur »), or dismiss the whole game; the server
 * keeps these verdicts, so a teammate's next send does not bring them back. My own app's line, when it sends one,
 * replaces the teammate's copy.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import { fmtClock } from '@/lib/mistakeInsights'
import { championLabel } from '@/lib/statsInsights'
import { cn } from '@/lib/utils'
import type { DetectionVerdict, TeamLabData } from '@/lib/teamMistakeLabCore'
import type { TeamMistakeLabApi } from '@/lib/teamMistakeLab'

const TIERS = ['fatal', 'critical', 'medium', 'trivial'] as const
const api = (): Partial<TeamMistakeLabApi> => window.api as unknown as Partial<TeamMistakeLabApi>

/** The games a teammate detected for me, newest first, with their lines. */
export function myDetections(data: Pick<TeamLabData, 'games' | 'mistakes' | 'myUserId'> | null) {
  if (!data?.myUserId) return []
  const me = data.myUserId
  return data.games
    .filter((g) => g.userId === me && g.submittedBy)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt))
    .map((g) => ({ game: g, lines: data.mistakes.filter((m) => m.matchId === g.matchId && m.userId === me).sort((a, b) => a.gameTimeSec - b.gameTimeSec) }))
}

export function MyDetectionsPanel({ groupId, data, names, onChanged, fill }: {
  groupId: string
  data: TeamLabData
  names: ReadonlyMap<string, string>
  onChanged: () => void
  fill: boolean
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const rows = useMemo(() => myDetections(data), [data])
  const [busy, setBusy] = useState<string | null>(null)

  const act = async (key: string, matchId: string, slug: string | null, at: number | null, v: DetectionVerdict) => {
    if (!api().teamLabReview) return
    setBusy(key)
    try {
      await api().teamLabReview!(groupId, matchId, slug, at, v)
      onChanged()
    } catch {
      toast({ title: t('teamLab.mine.error'), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className={cn('rounded-lg bg-surface p-4', fill && 'min-h-full')} aria-labelledby="tl-mine-title" data-lab-mine>
      <h3 id="tl-mine-title" className="text-sm font-semibold text-ink-hi">{t('teamLab.mine.title')}</h3>
      <p className="mt-1 text-xs text-ink-low">{t('teamLab.mine.hint')}</p>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-xs text-ink-low">{t('teamLab.mine.none')}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map(({ game: g, lines }) => (
            <li key={g.matchId} className="rounded-md border border-rule" data-lab-mine-game>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-rule px-3 py-2 text-xs">
                <span className="font-semibold text-ink-hi">{championLabel(g.champion)}</span>
                <span className="text-ink-low">{fmtDate(g.playedAt)}</span>
                <span className={g.win ? 'text-win' : 'text-fatale'}>{t(g.win ? 'mistakeLab.win' : 'mistakeLab.loss')}</span>
                <span className="text-ink-low">{t('teamLab.mine.by', { name: names.get(g.submittedBy!) ?? '?' })}</span>
                <Button variant="outline" size="sm" className="ml-auto h-7 px-2 text-xs" disabled={busy !== null}
                  onClick={() => { void act(`${g.matchId}|*`, g.matchId, null, null, { kind: 'dismissGame' }) }}>
                  {busy === `${g.matchId}|*` && <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden />}{t('teamLab.mine.dismissGame')}
                </Button>
              </div>
              {lines.length === 0 ? <p className="px-3 py-2 text-xs text-ink-low">{t('teamLab.mine.clean')}</p> : (
                <ul>
                  {lines.map((m) => {
                    const key = `${g.matchId}|${m.slug}|${m.gameTimeSec}`
                    return (
                      <li key={key} className="grid grid-cols-[3rem_minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-rule px-3 py-1.5 text-xs first:border-t-0">
                        <span className="tabular-nums text-ink-low">{fmtClock(m.gameTimeSec)}</span>
                        <span className="min-w-0 truncate text-ink-hi" title={m.label}>{t(`microReview.tag.${m.slug}`, { defaultValue: m.label })}</span>
                        <Select value={m.tier ?? ''} disabled={busy !== null} onValueChange={(v) => { void act(key, g.matchId, m.slug, m.gameTimeSec, { kind: 'tier', tier: v as typeof TIERS[number] }) }}>
                          <SelectTrigger className="h-7 w-[7.5rem] text-xs" aria-label={t('teamLab.mine.tier')}><SelectValue placeholder={t('teamLab.mine.tier')} /></SelectTrigger>
                          <SelectContent>{TIERS.map((x) => <SelectItem key={x} value={x}>{t(`mistakeLab.tier.name.${x}`)}</SelectItem>)}</SelectContent>
                        </Select>
                        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={busy !== null}
                          onClick={() => { void act(key, g.matchId, m.slug, m.gameTimeSec, { kind: 'dismiss' }) }}>
                          {busy === key && <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden />}{t('teamLab.mine.dismiss')}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
