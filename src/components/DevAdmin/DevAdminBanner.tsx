import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { FlaskConical, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChoiceRail } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { DEVADMIN_ROLES, type DevAdminRole } from '@/lib/devadminCore'
import { closeDevAdminView, openDevAdminView, restoreDevAdminView, useDevAdminStore } from '@/lib/devadminStore'

/**
 * 11/12/2026 · « Vue DevAdmin · essai à blanc »: always on while the view is open, in the page's flow (above it, never
 * over it): the group, the role switch (coach / analyste / joueur / manager) and « Quitter la vue ». A button that
 * would write says it was a dry run (event « ascend:dry-run » from the preload).
 */
export function DevAdminBanner() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const session = useDevAdminStore((s) => s.session)
  const busy = useDevAdminStore((s) => s.busy)

  useEffect(() => { void restoreDevAdminView() }, [])
  useEffect(() => {
    const onDry = () => toast({ title: t('devAdmin.dryRun'), description: t('devAdmin.dryRunDesc') })
    window.addEventListener('ascend:dry-run', onDry)
    return () => window.removeEventListener('ascend:dry-run', onDry)
  }, [t, toast])
  // The main process ends the view (its 2 hours are up, or a close elsewhere): the banner goes with it, and says so.
  useEffect(() => window.api.onDevAdminChanged?.((s) => {
    const open = useDevAdminStore.getState().session
    if (s || !open) return
    const expired = new Date(open.expiresAt).getTime() <= Date.now()
    void closeDevAdminView().catch(() => {})
    if (expired) toast({ title: t('devAdmin.expired') })
  }), [t, toast])
  // Audit beta.2: a role switch that fails says so (the view stays on the previous role).
  const switchRole = async (groupId: string, r: DevAdminRole) => {
    try { await openDevAdminView(groupId, r) } catch { toast({ title: t('devAdmin.openFailed'), variant: 'destructive' }) }
  }

  if (!session) return null
  return (
    <div role="status" data-testid="devadmin-banner"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-y border-fatale/60 bg-fatale/15 px-6 py-1.5">
      <span className="flex items-center gap-1.5 font-condensed text-sm font-extrabold uppercase tracking-wide text-fatale">
        <FlaskConical className="h-4 w-4" aria-hidden />{t('devAdmin.banner')}
      </span>
      <span className="min-w-0 truncate text-sm text-ink-hi">{session.groupName}</span>
      <ChoiceRail size="sm" label={t('devAdmin.roleLabel')} value={session.role} disabled={busy}
        options={DEVADMIN_ROLES.map((r) => ({ id: r, label: t(`devAdmin.roles.${r}`) }))}
        onChange={(r: DevAdminRole) => { void switchRole(session.groupId, r) }} />
      <Button size="sm" variant="outline" className="ml-auto h-7 gap-1.5" disabled={busy} onClick={() => { void closeDevAdminView().catch(() => {}) }}>
        <LogOut className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.leave')}
      </Button>
    </div>
  )
}
