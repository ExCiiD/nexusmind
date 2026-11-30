import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import type { NextScrimAvailability, ScrimPlayer } from '@/lib/dashboardExtrasCore'
import type { TeamMember } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { isServerNotReadyError } from '@/lib/matchEventView'

/**
 * « Relancer Nyx »: reminds the players who haven't answered for the next match (a notification, and a Discord DM when
 * they linked Discord; once per person and event every 6 h, server side: remind_event_responses). Calendar managers
 * only (`canRemind`); nothing when everyone answered.
 */
export function RemindButton({ next, className }: { next: NextScrimAvailability; className?: string }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const silent = next.players.filter((p) => p.state === 'unknown')
  if (silent.length === 0 || typeof window.api.calendarRemindResponses !== 'function') return null
  const remind = async () => {
    setBusy(true)
    try {
      const r = await window.api.calendarRemindResponses(next.event.id, silent.map((p) => p.userId))
      const at = r.skipped.map((s) => s.nextAt).sort()[0]
      toast({
        title: r.reminded.length ? t('organisation.reminded', { count: r.reminded.length }) : t('organisation.nobodyReminded'),
        description: r.skipped.length ? t('organisation.remindSkipped', { count: r.skipped.length, time: new Date(at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) }) : undefined,
        variant: r.reminded.length ? 'gold' : undefined,
      })
      setDone(true)
    } catch (err) {
      const msg = (err as Error)?.message ?? ''
      toast({
        title: t(/NOT_AVAILABLE/.test(msg) || isServerNotReadyError(err) ? 'organisation.remindNotDeployed' : /EVENT_PAST/.test(msg) ? 'organisation.remindPast' : /FORBIDDEN/.test(msg) ? 'organisation.remindForbidden' : 'sessionPrep.errors.generic'),
        variant: 'destructive',
      })
    } finally { setBusy(false) }
  }
  return (
    <Button variant="secondary" className={className} disabled={busy || done} onClick={() => void remind()} data-testid="remind-silent">
      {t('teamV2.next.remind', { names: silent.map((p) => p.displayName).join(', ') })}
    </Button>
  )
}

/** The next scrim or tournament game of the group within 14 days (docs/contracts/refonte-v2-data.md § 4), null when none. */
export function useNextScrim(groupId: string | null | undefined): NextScrimAvailability | null {
  const [next, setNext] = useState<NextScrimAvailability | null>(null)
  useEffect(() => {
    setNext(null)
    const get = window.api.dashboardNextScrim
    if (!groupId || typeof get !== 'function') return
    let alive = true
    get(groupId).then((n) => { if (alive) setNext(n) }).catch(() => { if (alive) setNext(null) })
    return () => { alive = false }
  }, [groupId])
  return next
}

const STATE_TONE: Record<ScrimPlayer['state'], string> = { available: 'text-win', partial: 'text-ink', unavailable: 'text-fatale', unknown: 'text-grave' }
const STATE_DOT: Record<ScrimPlayer['state'], string> = { available: 'bg-win', partial: 'bg-ink-low', unavailable: 'bg-fatale', unknown: 'bg-grave' }

/**
 * The Lobby's « Prochain » band (refonte v2, v2/27-lobby-desktop.png and v2/8-tel-lobby.png): the next match, who can
 * play it (« Présents : 4 sur 5 · Rook n'a pas répondu ») and « Ouvrir la prép. ». Nothing when no match is planned.
 */
export function NextScrimBand({ groupId, next: given, compact, canRemind }: { groupId: string; next?: NextScrimAvailability | null; compact?: boolean; canRemind?: boolean }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const fetched = useNextScrim(given === undefined ? groupId : null)
  const next = given === undefined ? fetched : given

  if (!next) return null
  const start = new Date(next.event.startsAt)
  const when = `${start.toLocaleDateString(i18n.language, { weekday: compact ? 'short' : 'long', day: 'numeric', month: 'short' })} · ${start.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}`
  const kind = next.event.kind === 'tournament' ? t('teamV2.next.tournament') : t('teamV2.next.scrim')
  const title = next.event.opponentName ? t('teamV2.next.vs', { kind, opponent: next.event.opponentName }) : next.event.title || kind
  const silent = next.players.filter((p) => p.state === 'unknown')
  const out = next.players.filter((p) => p.state === 'unavailable')

  return (
    <section className={cn('flex rounded-md border border-rule bg-surface', compact ? 'flex-col gap-2 px-4 py-3' : 'flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3.5')} data-testid="next-scrim-band">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-brand">{t('teamV2.next.label')}</p>
        <p className="mt-0.5 text-[15px] font-semibold text-ink-hi">
          {title}{next.event.boFormat ? ` · ${next.event.boFormat.replace(/^bo/i, 'Bo')}` : ''} <span className="font-medium text-ink">· {when}</span>
        </p>
      </div>
      <p className="text-[13px] font-medium text-ink">
        {t('teamV2.next.present', { available: next.available, total: next.total })}
        {silent.length > 0 && <> · <span className="text-grave">{t('teamV2.next.silent', { names: silent.map((p) => p.displayName).join(', '), count: silent.length })}</span></>}
        {out.length > 0 && <> · <span className="text-fatale">{t('teamV2.next.out', { names: out.map((p) => p.displayName).join(', '), count: out.length })}</span></>}
      </p>
      <div className={cn('flex gap-2', compact && 'flex-col')}>
        {canRemind && !compact && <RemindButton next={next} className="h-8" />}
        <Button variant="secondary" size="sm" className={cn(compact && 'h-10 w-full')} onClick={() => navigate(`/team-session/${next.event.id}`)}>
          {t('teamV2.next.open')}
        </Button>
      </div>
    </section>
  )
}

const LANE_ORDER = ['top', 'jungle', 'mid', 'adc', 'support']
const LANE_LABEL: Record<string, string> = { top: 'Top', jungle: 'Jungle', mid: 'Mid', middle: 'Mid', adc: 'ADC', bottom: 'ADC', support: 'Support', utility: 'Support' }

/**
 * The Lobby on a phone (refonte v2 lot 4, v2/8-tel-lobby.png): one player per line — initial, name, lane — with their
 * availability for the next match (« Pas répondu » in grave), starters in lane order. The cards stay under it.
 */
export function PhoneRoster({ members, next, canRemind }: { members: TeamMember[]; next: NextScrimAvailability | null; canRemind?: boolean }) {
  const { t } = useTranslation()
  if (members.length === 0) return null
  const stateOf = (m: TeamMember) => next?.players.find((p) => p.displayName.toLowerCase() === m.displayName.toLowerCase())?.state ?? null
  const sorted = [...members].sort((a, b) => {
    const ia = LANE_ORDER.indexOf(a.role?.toLowerCase()), ib = LANE_ORDER.indexOf(b.role?.toLowerCase())
    return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib)
  })
  return (
    <div className="space-y-4 md:hidden">
    <ul className="space-y-2" data-testid="phone-roster">
      {sorted.map((m) => {
        const state = stateOf(m)
        return (
          <li key={m.id} className="flex min-h-14 items-center gap-3 rounded-md border border-rule bg-surface px-3">
            <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-raised text-sm font-semibold text-ink-hi">{m.displayName.charAt(0).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ink-hi">{m.displayName}</span>
              <span className="block truncate text-xs font-medium text-ink-low">{LANE_LABEL[m.role?.toLowerCase()] ?? m.role}{m.ign ? ` · ${m.ign}${m.tagLine ? `#${m.tagLine}` : ''}` : ''}</span>
            </span>
            {state && (
              <span className={cn('flex shrink-0 items-center gap-1.5 text-[13px] font-medium', STATE_TONE[state])}>
                <span aria-hidden className={cn('h-2 w-2 rounded-full', STATE_DOT[state])} />{t(`teamV2.state.${state}`)}
              </span>
            )}
          </li>
        )
      })}
    </ul>
    {/* v2/8: one action at the bottom, « Relancer Nyx ». */}
    {canRemind && next && <RemindButton next={next} className="h-11 w-full" />}
    </div>
  )
}
