import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DockPortal } from '@/components/Layout/NoticeDock'
import type { TeamPackGroup } from '@/lib/collab'

/**
 * 10/12/2026 (Cyber IP1, DECISIONS 10/12): in a group created by a team link, the creator (the Ascend team) stays with
 * staff access during the beta. The players are told: once, in the notice dock, the first time the app sees the
 * group (« Compris » keeps it closed on this device), and always in the group's card (PackOversightBlock).
 */
const ACK_KEY = 'ascend:pack-oversight-ack'
const acked = (): string[] => { try { return JSON.parse(localStorage.getItem(ACK_KEY) ?? '[]') as string[] } catch { return [] } }
const ack = (groupId: string) => { try { localStorage.setItem(ACK_KEY, JSON.stringify([...new Set([...acked(), groupId])])) } catch { /* private mode */ } }

function useTeamPackGroups(): TeamPackGroup[] {
  const [groups, setGroups] = useState<TeamPackGroup[]>([])
  useEffect(() => {
    let alive = true
    void window.api.collabMyTeamPackGroups?.().then((g) => { if (alive) setGroups(g ?? []) }).catch(() => {})
    return () => { alive = false }
  }, [])
  return groups
}

/** `here`: shown inside Groupes, where the sharing switches are just below (audit 10/12: it pointed to Groupes from Groupes). */
function useNotice(p: TeamPackGroup, here = false) {
  const { t } = useTranslation()
  const name = (p.creatorName || '—').split('#')[0]
  return {
    title: t('packOversight.title', { name }),
    body: t('packOversight.body', { name, group: p.groupName, role: t(`coaching.roles.${p.creatorRole}`).toLowerCase(), where: t(here ? 'packOversight.whereHere' : 'packOversight.whereDock') }),
  }
}

/** The one-time notice, in the dock (never over the page). */
export function PackOversightNotice() {
  const groups = useTeamPackGroups()
  const [closed, setClosed] = useState<string[]>(acked)
  const next = groups.find((g) => !closed.includes(g.groupId))
  if (!next) return null
  return <DockNotice key={next.groupId} pack={next} onAck={() => { ack(next.groupId); setClosed(acked()) }} />
}

function DockNotice({ pack, onAck }: { pack: TeamPackGroup; onAck: () => void }) {
  const { t } = useTranslation()
  const { title, body } = useNotice(pack)
  return (
    <DockPortal side="end" role="status" aria-label={title} fixedClassName="fixed bottom-4 right-4 z-toast" data-testid="pack-oversight-notice"
      className="flex w-[520px] min-w-0 max-w-full items-start gap-3 rounded-lg border border-hextech-gold/50 bg-hextech-dark px-3 py-2.5 shadow-2xl animate-fade-in">
      <Eye className="mt-0.5 h-4 w-4 shrink-0 text-hextech-gold" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-hextech-text-bright">{title}</p>
        <p className="mt-0.5 text-xs text-hextech-text">{body}</p>
      </div>
      <Button size="sm" className="h-7 shrink-0 self-center px-3 text-xs" onClick={onAck}>{t('packOversight.ok')}</Button>
    </DockPortal>
  )
}

/** Always shown in the group's card for its members (not for the creator). */
export function PackOversightBlock({ groupId }: { groupId: string }) {
  const groups = useTeamPackGroups()
  const pack = groups.find((g) => g.groupId === groupId)
  return pack ? <PackOversightLine pack={pack} /> : null
}

function PackOversightLine({ pack }: { pack: TeamPackGroup }) {
  const { title, body } = useNotice(pack, true)
  return (
    <div className="flex items-start gap-2 rounded-lg border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2" data-testid="pack-oversight-block">
      <Eye className="mt-0.5 h-4 w-4 shrink-0 text-hextech-gold" aria-hidden />
      <p className="min-w-0 text-xs text-hextech-text-bright"><span className="font-semibold">{title}.</span> {body}</p>
    </div>
  )
}
