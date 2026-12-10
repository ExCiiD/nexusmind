import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import { toLogoImage } from '@/components/Coaching/GroupLogo'
import { tournamentLogoOf } from './useTournaments'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { TOURNAMENT_COLORS } from '@/lib/tournamentView'
import { TournamentPill } from './TournamentPill'

/**
 * Lot 26 · Révision 1: a tournament's colour among 8 (the pill shows it, it tints the reward card), and « Logo officiel
 * facultatif · Importer » under it (tournamentUploadLogo: the same 256 px WebP as the group logo; its path goes into the
 * tournament, its address is built with tournamentLogoUrl).
 */
export function ColorPicker({ name, value, onChange, group, logoPath, onLogo }: {
  name: string
  value: string
  onChange: (c: string) => void
  group?: Group
  logoPath?: string | null
  onLogo?: (path: string | null) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const canImport = !!group && !!onLogo && typeof (window.api as { tournamentUploadLogo?: unknown }).tournamentUploadLogo === 'function'
  const pick = async (f: File | undefined) => {
    if (!f || !group || !onLogo) return
    setBusy(true)
    try { onLogo(await window.api.tournamentUploadLogo(group.id, await toLogoImage(f))) }
    catch { toast({ title: t('tournament.identity.importFailed'), variant: 'destructive' }) }
    finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  const onImport = canImport ? () => file.current?.click() : undefined
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-3 rounded-md border border-hextech-border-dim px-3 py-2">
        <TournamentPill name={name || '?'} color={value} size={30} logoUrl={logoPath ? tournamentLogoOf(logoPath, group) : null} />
        <div className="min-w-0">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('tournament.identity.color')}>
            {TOURNAMENT_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} onClick={() => onChange(c)}
                className={cn('h-5 w-5 rounded-[5px] border-2 transition-transform hover:scale-110', value === c ? 'border-hextech-text-bright' : 'border-transparent')}
                style={{ backgroundColor: c }} />
            ))}
          </div>
          <p className="mt-1 text-[11px] text-hextech-text-dim">{t('tournament.identity.tints')}</p>
        </div>
      </div>
      <div className="flex items-start justify-between gap-3 text-xs text-hextech-text">
        <p>{t('tournament.identity.logoHint')}</p>
        {onImport && (
          <span className="flex shrink-0 items-center gap-2">
            {logoPath && onLogo && <button type="button" onClick={() => onLogo(null)} className="text-hextech-text-dim hover:text-hextech-red">{t('common.delete')}</button>}
            <button type="button" onClick={onImport} disabled={busy} className="flex items-center gap-1 font-semibold text-hextech-gold hover:underline">
              {busy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}{t(logoPath ? 'tournament.identity.replace' : 'tournament.identity.import')}
            </button>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]) }} />
          </span>
        )}
      </div>
    </div>
  )
}

/** « Reset de grande finale » and « Match pour la 3e place » (P4, P5: off by default); one of them hidden when the format has none. */
export function BracketOptions({ reset, third, onReset, onThird, hideThird, hideReset }: {
  reset: boolean; third: boolean; onReset: (v: boolean) => void; onThird: (v: boolean) => void; hideThird?: boolean; hideReset?: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="space-y-1.5">
      {!hideThird && <div className="flex items-center gap-2.5 text-xs">
        <Switch checked={third} onCheckedChange={onThird} aria-label={t('tournament.options.third')} />
        <span><b className="text-hextech-text-bright">{t('tournament.options.third')}</b> <span className="text-hextech-text-dim">· {t('tournament.options.thirdHint')}</span></span>
      </div>}
      {!hideReset && <div className="flex items-center gap-2.5 text-xs">
        <Switch checked={reset} onCheckedChange={onReset} aria-label={t('tournament.options.reset')} />
        <span><b className="text-hextech-text-bright">{t('tournament.options.reset')}</b> <span className="text-hextech-text-dim">· {t('tournament.options.resetHint')}</span></span>
      </div>}
    </div>
  )
}

/** A segmented choice (BO, format, kind) in the dialogs' style. */
export function Segment<T extends string>({ value, options, onChange, label, className }: {
  value: T
  options: Array<{ id: T; label: string }>
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  return (
    <div className={cn('flex overflow-hidden rounded-md border border-hextech-border-dim', className)} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cn('px-3 py-1.5 text-xs font-semibold', value === o.id ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
