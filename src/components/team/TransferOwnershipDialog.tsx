import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Crown } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ChoiceRail } from '@/components/ui/game-controls'
import { DEFAULT_HANDOVER_ROLE, type HandoverRole } from '@/lib/collab'

type MyNewRole = HandoverRole
const MY_NEW_ROLES: readonly MyNewRole[] = ['analyst', 'coach', 'manager', 'player', 'none']

/**
 * 10/12/2026 (team link generator): the owner hands the group to a member. A group has one owner
 * (transfer_group_ownership), so the owner picks the role they keep. Analyst by default: still reads the team's data
 * (beta oversight), without managing it.
 */
export function TransferOwnershipDialog({ open, onOpenChange, memberName, onConfirm }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  memberName: string
  onConfirm: (myNewRole: MyNewRole) => void
}) {
  const { t } = useTranslation()
  const [mine, setMine] = useState<MyNewRole>(DEFAULT_HANDOVER_ROLE)
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) setMine(DEFAULT_HANDOVER_ROLE); onOpenChange(o) }}>
      <DialogContent className="max-w-md" data-testid="transfer-ownership">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Crown className="h-5 w-5 text-brand" aria-hidden />{t('coaching.groups.transfer.title', { name: memberName })}</DialogTitle>
          <DialogDescription>{t('coaching.groups.transfer.desc', { name: memberName })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 rounded-lg border border-rule bg-ground/40 p-3">
          <p className="gc-label">{t('coaching.groups.transfer.myRole')}</p>
          <ChoiceRail size="sm" label={t('coaching.groups.transfer.myRole')} value={mine}
            options={MY_NEW_ROLES.map((r) => ({ id: r, label: r === 'none' ? t('coaching.groups.transfer.leave') : t(`coaching.roles.${r}`) }))}
            onChange={setMine} />
          <p className="text-xs text-ink-low">{t(`coaching.groups.transfer.hint.${mine}`)}</p>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={() => { onConfirm(mine); onOpenChange(false) }}>{t('coaching.groups.transfer.confirm')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
