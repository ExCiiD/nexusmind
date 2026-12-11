import { useTranslation } from 'react-i18next'
import { Switch } from '@/components/ui/switch'
import { ChoiceRail } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { useUserStore } from '@/store/useUserStore'
import { MIC_INTENSITIES, normalizeMicProcessing, type MicProcessingPref } from '@/lib/micProcessingPref'

/**
 * Paramètres › Enregistrement › Micro (DECISIONS 10/12): « Traitement du micro » — a noise gate that lowers the mic
 * between sentences (breathing, keyboard) and a compressor that evens the voice. On by default, three intensities.
 * Applies from the next recording.
 */
export function MicProcessingSection() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const user = useUserStore((s) => s.user)
  const value = normalizeMicProcessing(user?.micProcessing)

  const save = async (next: MicProcessingPref) => {
    if (!user) return
    const prev = user.micProcessing
    useUserStore.setState({ user: { ...user, micProcessing: next } })
    try {
      await window.api.updateUser({ micProcessing: next })
    } catch {
      useUserStore.setState({ user: { ...user, micProcessing: prev } })
      toast({ title: t('settings.rec.micProcessing.saveFailed'), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-hextech-border-dim p-3" data-testid="mic-processing">
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor="mic-processing" className="text-xs font-medium text-hextech-text-bright">{t('settings.rec.micProcessing.title')}</label>
          <p id="mic-processing-desc" className="mt-0.5 text-[11px] text-hextech-text-dim">{t('settings.rec.micProcessing.desc')}</p>
        </div>
        <Switch id="mic-processing" checked={value.enabled} onCheckedChange={(v) => void save({ ...value, enabled: v })} aria-describedby="mic-processing-desc" className="mt-0.5" />
      </div>
      {value.enabled && (
        // Audit beta.2 I10 (DECISIONS 10/12 « Onglets »): the settings page's framed one-choice rail, no more pills.
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-hextech-text-dim" aria-hidden>{t('settings.rec.micProcessing.intensity')}</span>
          <ChoiceRail size="sm" label={t('settings.rec.micProcessing.intensity')} value={value.intensity} onChange={(v) => void save({ ...value, intensity: v })}
            options={MIC_INTENSITIES.map((v) => ({ id: v, label: t(`settings.rec.micProcessing.level.${v}`), title: t(`settings.rec.micProcessing.hint.${v}`) }))} />
        </div>
      )}
    </div>
  )
}
