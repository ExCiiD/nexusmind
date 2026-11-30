/**
 * Lot 12 (DIRECTION « Lot 12 », maquette v2/37): the mark of a player without an Ascend account, the same on every
 * screen. « Essai » (active trial file) has the accent border; « Invité » (roster guest) the strong rule and low text.
 * The marks come from the group's guests and, for the staff, its trial files (pure part: src/lib/guestMarkCore.ts).
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { buildGuestMarks, eventGuests, type EventGuest, type GuestMark, type GuestMarkKind } from '@/lib/guestMarkCore'
import { guestIsEventPlayer } from '@/lib/tryoutsLogic'
import type { GuestPlayer, TrialCandidate } from '@/lib/trials'
import { cn } from '@/lib/utils'

/** « Essai » / « Invité » */
export function GuestTag({ kind, className }: { kind: GuestMarkKind; className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded border px-1.5 text-[10px] font-semibold leading-4',
        kind === 'trial' ? 'border-brand text-brand' : 'border-rule-strong text-ink-low',
        className,
      )}
    >
      {t(kind === 'trial' ? 'guestMark.trial' : 'guestMark.guest')}
    </span>
  )
}

/** « sans compte » */
export function NoAccount({ className }: { className?: string }) {
  const { t } = useTranslation()
  return <span className={cn('text-ink-low', className)}>{t('guestMark.noAccount')}</span>
}

/** Where a mark leads: the trial file in Essais (a plain guest has none). */
export const trialFileHref = (m: GuestMark | null | undefined): string | null =>
  m?.candidateId ? `/management?tab=trials&candidate=${encodeURIComponent(m.candidateId)}` : null

/**
 * The group's guests, marked. The key starts with « trials » so it is refreshed with the tryouts
 * (invalidateGroupTryouts invalidates by prefix). A player who may not read the trial files gets « Invité » only.
 */
export function useGuestMarks(groupId: string | null | undefined): { markOf: (guestId: string | null | undefined) => GuestMark | null; guests: GuestPlayer[]; eventGuests: EventGuest[]; ready: boolean } {
  const q = useCachedResource<{ guests: GuestPlayer[]; trials: TrialCandidate[] | null }>(groupId ? groupKey(groupId, 'trials-marks') : null, async () => {
    const [guests, trials] = await Promise.all([
      window.api.guestsList ? window.api.guestsList(groupId!).catch(() => [] as GuestPlayer[]) : Promise.resolve([] as GuestPlayer[]),
      window.api.trialsList ? window.api.trialsList(groupId!).catch(() => null) : Promise.resolve(null),
    ])
    return { guests, trials }
  })
  const marks = useMemo(() => buildGuestMarks(q.data?.guests ?? [], q.data?.trials ?? null), [q.data])
  const forEvents = useMemo(() => eventGuests(q.data?.guests ?? [], q.data?.trials ?? null, guestIsEventPlayer), [q.data])
  return {
    markOf: (id) => (id ? marks.get(id) ?? null : null),
    guests: q.data?.guests ?? [],
    eventGuests: forEvents,
    ready: !!q.data,
  }
}
