/**
 * Staff XP in the renderer (DECISIONS 06/12 « XP du staff : toutes les actions »; table: src/lib/staffXpCore.ts).
 *  - <StaffXpToasts />: one « +N XP · action » toast per action paid (`xp:gained`: the server's trigger for a group
 *    action, the main process for a local one); the level follows (user store re-read: local XP + server staff XP).
 *  - <StaffXpHistoryLine />: one line in the profile's ascension path (the latest staff XP); a click opens the history.
 *    Shown once there is something in it, so players who never organise see nothing new.
 * The web app has its own bridge (web/src/staffXpWeb.ts): same events and history, read from the server.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { History } from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { useUserStore } from '@/store/useUserStore'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { StaffXpHistoryRow, StaffXpTotals } from '@/lib/staffXpCore'
import { getLevelFromXp } from '@/lib/utils'
import { cn } from '@/lib/utils'

const GAINED = 'staff-xp:gained'

export function StaffXpToasts() {
  const { t } = useTranslation()
  const refreshUser = useUserStore((s) => s.refreshUser)
  useEffect(() => {
    const on = window.api?.onXpGained
    if (typeof on !== 'function') return
    const offGained = on((e) => {
      void refreshUser()
      toast({ title: t('staffXp.toast', { xp: e.xp, action: t(`staffXp.actions.${e.action}`) }) })
      window.dispatchEvent(new CustomEvent(GAINED))
    })
    // Counter-audit N20: the server cannot pay group actions yet: said (once a session), never a « +N XP » it did not pay.
    const offPending = window.api?.onXpPending?.(() => { toast({ title: t('staffXp.pending') }) })
    return () => { offGained(); offPending?.() }
  }, [refreshUser, t])
  return null
}

function useStaffXpHistory(): StaffXpHistoryRow[] | null {
  const [rows, setRows] = useState<StaffXpHistoryRow[] | null>(null)
  useEffect(() => {
    const read = window.api?.xpHistory
    if (typeof read !== 'function') return
    let alive = true
    const load = () => { read(50).then((r) => { if (alive) setRows(r) }).catch(() => { if (alive) setRows([]) }) }
    load()
    window.addEventListener(GAINED, load)
    return () => { alive = false; window.removeEventListener(GAINED, load) }
  }, [])
  return rows
}

export function StaffXpHistoryLine({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const rows = useStaffXpHistory()
  const [open, setOpen] = useState(false)
  if (!rows || rows.length === 0) return null
  const last = rows[0]
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  const label = (r: StaffXpHistoryRow) => t(`staffXp.actions.${r.action}`, { defaultValue: r.action })
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className={cn('flex w-full min-w-0 items-center gap-1.5 rounded text-left text-[11px] text-hextech-text-dim hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}>
        <History className="h-3 w-3 shrink-0 text-hextech-gold" />
        <span className="shrink-0 font-semibold">{t('staffXp.historyTitle')}</span>
        <span className="min-w-0 truncate">· {t('staffXp.toast', { xp: last.xp, action: label(last) })}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('staffXp.historyTitle')}</DialogTitle>
            <DialogDescription>{t('staffXp.historyHint')}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-[60vh] space-y-1 overflow-y-auto pr-1">
            {rows.map((r, i) => (
              <li key={`${r.createdAt}-${i}`} className="flex items-baseline gap-2 text-xs">
                <span className={cn('w-10 shrink-0 text-right font-mono font-semibold tabular-nums', r.revoked ? 'text-hextech-text-dim line-through' : 'text-hextech-gold')}>+{r.xp}</span>
                <span className={cn('min-w-0 flex-1 truncate', r.revoked ? 'text-hextech-text-dim' : 'text-hextech-text')}>
                  {label(r)}
                  {r.revoked && <span className="ml-1 text-[10px] uppercase">· {t('staffXp.revoked')}</span>}
                </span>
                <time dateTime={r.createdAt} className="shrink-0 text-[10px] tabular-nums text-hextech-text-dim">{fmt.format(new Date(r.createdAt))}</time>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}

/**
 * The level and its XP (local + server staff XP), then the history line: for the web app's account page, where there
 * is no profile page. Same numbers as the desktop's sidebar and profile.
 */
export function StaffXpLevelCard({ className }: { className?: string }) {
  const { t } = useTranslation()
  const [totals, setTotals] = useState<StaffXpTotals | null>(null)
  useEffect(() => {
    const read = window.api?.xpTotals
    if (typeof read !== 'function') return
    let alive = true
    const load = () => { read().then((v) => { if (alive) setTotals(v) }).catch(() => {}) }
    load()
    window.addEventListener(GAINED, load)
    return () => { alive = false; window.removeEventListener(GAINED, load) }
  }, [])
  if (!totals) return null
  const lv = getLevelFromXp(totals.totalXp)
  return (
    <section className={cn('rounded-xl border border-hextech-border-dim panel-surface p-4', className)} aria-label={t('staffXp.levelTitle')}>
      <p className="text-sm font-semibold text-hextech-text-bright">{t('staffXp.level', { level: lv.level, xp: totals.totalXp })}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-hextech-border-dim" aria-hidden>
        <div className="h-full rounded-full bg-hextech-gold" style={{ width: `${Math.round((lv.currentXp / Math.max(1, lv.nextLevelXp)) * 100)}%` }} />
      </div>
      <p className="mt-1.5 text-[11px] text-hextech-text-dim">{t('staffXp.levelSplit', { local: totals.localXp, staff: totals.staffXp })}</p>
      <StaffXpHistoryLine className="mt-1.5" />
    </section>
  )
}
