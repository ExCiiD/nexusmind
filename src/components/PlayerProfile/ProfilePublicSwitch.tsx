import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'

const hasApi = () => typeof (window.api as { trophiesSetPublic?: unknown } | undefined)?.trophiesSetPublic === 'function'

/**
 * « Profil public » (DECISIONS 07/12: one switch, off by default, for the palmarès, tournaments and scrims), in the
 * profile's header on every tab (v2.0 audit: it was only in the trophy room, without feedback). A toast says what changed.
 */
export function ProfilePublicSwitch() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!hasApi()) return
    window.api.trophiesGetPublic().then(setOn).catch(() => {})
  }, [])
  const toggle = async (v: boolean) => {
    setBusy(true)
    try {
      const next = await window.api.trophiesSetPublic(v)
      setOn(next)
      toast({ title: t(next ? 'playerProfile.public.onToast' : 'playerProfile.public.offToast') })
    } catch {
      toast({ title: t('rewards.publicFailed'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  return (
    <label className="flex items-center gap-2 rounded-md border border-rule px-2.5 py-1.5" title={on ? t('rewards.publicOn') : t('rewards.publicOff')} data-testid="profile-public-switch">
      <Switch checked={on} disabled={busy || !hasApi()} onCheckedChange={(v) => { void toggle(v) }} aria-label={t('rewards.public')} />
      <span className="text-sm font-semibold text-ink-hi">{t('rewards.public')}</span>
      <span className="text-xs text-ink-low">{t(on ? 'playerProfile.public.on' : 'playerProfile.public.off')}</span>
    </label>
  )
}
