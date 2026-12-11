import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useTeamFollowup } from './useTeamFollowup'
import { SubTabs } from './followupUi'
import type { CoachSubTab, FollowupCtx } from './followupShared'
import { FollowupWeek } from './FollowupWeek'
import { FollowupPointsKpi } from './FollowupPointsKpi'
import { FollowupNotes } from './FollowupNotes'
import { FollowupAgendas } from './FollowupAgendas'
import { PlayerPlanTab, PlayerResourcesTab, PlayerTeamTab } from './PlayerCoaching'

const SUBS: CoachSubTab[] = ['week', 'points', 'notes', 'agendas']

/** The sub-tab and the agenda's session, kept in the URL (`?ft=`, `&ev=`) so a link opens them. */
function useFollowupParams() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('ft') as CoachSubTab | null
  const sub: CoachSubTab = raw && SUBS.includes(raw) ? raw : 'week'
  const eventId = params.get('ev')
  const set = (patch: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(patch)) { if (v == null) n.delete(k); else n.set(k, v) }
    return n
  }, { replace: true })
  return { sub, eventId, set }
}

/**
 * Coaching › Suivi équipe (Lot 19, decision of 03/12): where the coach organises the team's follow-up, in 4 sub-tabs —
 * Cette semaine · Points et KPI · Notes et ressources · Ordres du jour. The coach (or the owner) writes; the other staff
 * read (« Lecture seule · seul le coach modifie », maquettes 45-staff-*). Every sub-tab fills the window, no page scroll.
 */
export function TeamFollowupSection({ groupId, myUserId, nameOf, canEdit }: { groupId: string; myUserId: string; nameOf: (id: string) => string; canEdit: boolean }) {
  const { t } = useTranslation()
  const f = useTeamFollowup(groupId)
  const { sub, eventId, set } = useFollowupParams()
  const tabs = useMemo(() => SUBS.map((id) => ({ id, label: t(`followup.sub.${id}`) })), [t])
  if (!f.data) return <Loader2 className="h-5 w-5 animate-spin text-ink-low" />
  const ctx: FollowupCtx = {
    groupId, myUserId, nameOf, canEdit, f, data: f.data,
    goTab: (x) => set({ ft: x }),
    openAgenda: (id) => set({ ft: 'agendas', ev: id }),
  }
  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1" data-testid="team-followup">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><SubTabs tabs={tabs} active={sub} onChange={(x) => set({ ft: x })} label={t('followup.sub.label')} /></div>
        {!canEdit && <span className="mb-2 inline-flex h-6 shrink-0 items-center rounded-full border border-side px-2.5 text-[12px] font-medium text-side" data-testid="followup-readonly">{t('followup.readOnly')}</span>}
      </div>
      {sub === 'week' && <FollowupWeek ctx={ctx} />}
      {sub === 'points' && <FollowupPointsKpi ctx={ctx} />}
      {sub === 'notes' && <FollowupNotes ctx={ctx} />}
      {sub === 'agendas' && <FollowupAgendas ctx={ctx} eventId={eventId} onPick={(id) => set({ ev: id })} />}
    </div>
  )
}

/** The player's tabs (Mon plan de développement, Équipe, Ressources) read the same data, without editing. */
export function PlayerFollowupTab({ groupId, myUserId, nameOf, view, extra }: { groupId: string; myUserId: string; nameOf: (id: string) => string; view: 'plan' | 'team' | 'resources'; extra?: ReactNode }) {
  const f = useTeamFollowup(groupId)
  if (!f.data) return <Loader2 className="h-5 w-5 animate-spin text-ink-low" />
  const ctx: FollowupCtx = { groupId, myUserId, nameOf, canEdit: false, f, data: f.data, goTab: () => {}, openAgenda: () => {} }
  return view === 'plan' ? <PlayerPlanTab ctx={ctx} extra={extra} /> : view === 'team' ? <PlayerTeamTab ctx={ctx} /> : <PlayerResourcesTab ctx={ctx} />
}
