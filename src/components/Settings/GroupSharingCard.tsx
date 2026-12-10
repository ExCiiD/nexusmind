import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TogglePanel } from '@/components/ui/game-controls'
import { useCollab } from '@/hooks/useCollab'
import { useWellbeingConsent } from '@/hooks/useWellbeingConsent'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group, type GroupSharing } from '@/lib/collab'

const KEYS = [
  ['shareReviews', 'coaching.sharing.reviews'],
  ['shareStats', 'coaching.sharing.stats'],
  ['shareTeam', 'coaching.sharing.team'],
  ['shareWellbeing', 'coaching.sharing.wellbeing'],
] as const

/**
 * Final check 10/12 (F6, Paramètres › Confidentialité at 1920: 350 px of background under the cards): what each of my
 * groups can see of my data — the same switches as Management › Groupes (« Ce que ce groupe peut voir »), gathered where
 * the privacy settings are. The owner of a group shares nothing to it (they read what its members share). Wellbeing can
 * be shared only once its storage was agreed to (CyberSecurity), turning it off always works.
 */
export function GroupSharingCard({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { available, groups, reload } = useCollab()
  const { granted, available: consentApi } = useWellbeingConsent()
  const [busy, setBusy] = useState<string | null>(null)

  if (!available || groups.length === 0) return null

  const change = async (g: Group, patch: Partial<GroupSharing>) => {
    setBusy(g.id)
    try {
      await window.api.collabSetSharing(g.id, { ...g.sharing, ...patch })
      await reload()
    } catch (err) {
      toast({ title: t((err as Error)?.message?.includes('WELLBEING_CONSENT_REQUIRED') ? 'coaching.errors.WELLBEING_CONSENT_REQUIRED' : collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-hextech-gold" aria-hidden />{t('settings.groupSharing.title')}
        </CardTitle>
        <CardDescription>{t('settings.groupSharing.desc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`share-${g.id}`} className="space-y-2">
            <h4 id={`share-${g.id}`} className="flex items-baseline gap-2 text-sm font-semibold text-ink-hi">
              {g.name}
              <span className="text-xs font-normal text-ink-low">{t(`coaching.roles.${g.myRole}`, { defaultValue: g.myRole })}</span>
              {busy === g.id && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-low" aria-hidden />}
            </h4>
            {g.myRole === 'owner' ? (
              <p className="text-xs text-ink-low">{t('settings.groupSharing.owner')}</p>
            ) : (
              <div className="grid gap-2 xl:grid-cols-2">
                {KEYS.map(([key, label]) => {
                  const blocked = key === 'shareWellbeing' && consentApi && !granted && !g.sharing[key]
                  return (
                    <TogglePanel key={key} checked={g.sharing[key]} disabled={busy !== null || blocked} title={t(label)}
                      hint={blocked ? t('wellbeing.consent.shareBlocked') : undefined}
                      onCheckedChange={(v) => { void change(g, { [key]: v }) }} />
                  )
                })}
              </div>
            )}
          </section>
        ))}
        <p className="text-xs text-ink-low">{t('coaching.sharing.hint')}</p>
      </CardContent>
    </Card>
  )
}
