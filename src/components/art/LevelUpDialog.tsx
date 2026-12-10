/**
 * 06/12 « second Midjourney batch »: the level-up moment. There was none (only « +N XP » toasts): when the user's level
 * rises, a short dialog shows the burst with the new level. The level last shown is kept per account on this device;
 * the first run only records it (no dialog for levels earned before this version).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUserStore } from '@/store/useUserStore'
import { getLevelFromXp } from '@/lib/utils'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { LevelUpBurst } from './LevelUpBurst'

const KEY = (id: string) => `ascend_level_seen_${id}`

/** The level to celebrate, or null; records `level` as seen. Pure but for storage, so it is testable. */
export function levelToCelebrate(storage: Pick<Storage, 'getItem' | 'setItem'>, userId: string, level: number): number | null {
  const raw = storage.getItem(KEY(userId))
  const seen = raw == null ? null : Number(raw)
  if (seen === null || !Number.isFinite(seen) || level > seen) storage.setItem(KEY(userId), String(level))
  return seen !== null && Number.isFinite(seen) && level > seen ? level : null
}

export function LevelUpDialog() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const [shown, setShown] = useState<number | null>(null)
  const level = user ? getLevelFromXp(user.xp).level : null
  useEffect(() => {
    if (!user || level === null) return
    try {
      const up = levelToCelebrate(localStorage, user.id, level)
      if (up !== null) setShown(up)
    } catch { /* storage unavailable: no celebration */ }
  }, [user?.id, level]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={shown !== null} onOpenChange={(o) => { if (!o) setShown(null) }}>
      <DialogContent className="max-w-sm text-center" data-testid="level-up-dialog">
        <div className="flex flex-col items-center gap-3">
          {shown !== null && <LevelUpBurst level={shown} size={192} />}
          <DialogTitle className="font-display text-2xl font-bold uppercase text-ink-hi">{t('levelUp.title', { level: shown ?? 0 })}</DialogTitle>
          <DialogDescription className="text-sm text-ink">{t('levelUp.desc')}</DialogDescription>
          <Button className="mt-1" onClick={() => setShown(null)} autoFocus>{t('levelUp.ok')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
