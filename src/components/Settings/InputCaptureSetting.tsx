import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'

/**
 * Paramètres › Enregistrement (DECISIONS 10/12): « Enregistrer les inputs clavier et souris ». Off by default.
 * Only during a recorded game, never while the chat is open, shown only in the replay player, kept on this PC.
 * Desktop only (the web build has no recorder): absent API → nothing rendered.
 */
export function InputCaptureSetting() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const api = typeof window !== 'undefined' ? window.api : undefined
  const supported = typeof api?.inputCaptureGet === 'function'
  const [on, setOn] = useState<boolean | null>(null)

  useEffect(() => {
    if (!supported) return
    let alive = true
    api.inputCaptureGet().then((v) => { if (alive) setOn(v) }).catch(() => { if (alive) setOn(false) })
    return () => { alive = false }
  }, [api, supported])

  if (!supported) return null

  const change = async (v: boolean) => {
    const prev = on
    setOn(v)
    try {
      setOn(await api.inputCaptureSet(v))
    } catch {
      setOn(prev)
      toast({ title: t('inputDisplay.setting.saveFailed'), variant: 'destructive' })
    }
  }

  return (
    <div className="flex items-start justify-between gap-4" data-testid="input-capture-setting">
      <div>
        <label htmlFor="input-capture" className="text-sm font-medium text-hextech-text-bright">{t('inputDisplay.setting.title')}</label>
        <p id="input-capture-desc" className="mt-0.5 text-xs text-hextech-text-dim">{t('inputDisplay.setting.desc')}</p>
      </div>
      <Switch id="input-capture" checked={!!on} disabled={on === null} onCheckedChange={(v) => void change(v)} aria-describedby="input-capture-desc" className="mt-0.5" />
    </div>
  )
}
