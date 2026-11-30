import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUserStore } from '@/store/useUserStore'
import { cn } from '@/lib/utils'

/** The recorder's state in the header (refonte v2): « Enregistreur prêt », « Enregistrement… » (the one pulsing dot) or off. Desktop only. */
export function RecorderStatus() {
  const { t } = useTranslation()
  const autoRecord = useUserStore((s) => s.user?.autoRecord)
  const [recording, setRecording] = useState(false)
  const read = useCallback(() => { window.api.getCaptureStatus?.().then((s) => setRecording(s.isRecording)).catch(() => {}) }, [])
  useEffect(() => {
    read()
    const on = window.api.onRecordingStarted?.(() => setRecording(true))
    const off = window.api.onRecordingStopped?.(() => setRecording(false))
    const id = setInterval(read, 60_000)
    return () => { on?.(); off?.(); clearInterval(id) }
  }, [read])
  const state = recording ? 'recording' : autoRecord ? 'ready' : 'off'
  return (
    <span className="flex items-center gap-2 text-[13px] font-medium text-ink" role="status">
      <span aria-hidden className={cn('h-2 w-2 rounded-full', state === 'recording' ? 'rec-pulse bg-fatale' : state === 'ready' ? 'bg-win' : 'bg-field')} />
      {t(`recorder.${state}`)}
    </span>
  )
}
