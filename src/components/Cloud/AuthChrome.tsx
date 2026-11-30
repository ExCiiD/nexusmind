import { useTranslation } from 'react-i18next'
import { AscendMark } from '@/components/Brand/AscendMark'
import { RiotLegalNotice } from '@/components/legal/RiotLegalNotice'
import { cn } from '@/lib/utils'

/**
 * The pieces shared by the screens shown before the app (refonte v2, lot 3: v2/5-connexion.png, v2/6-onboarding-compte.png):
 * the « A d'éclats » logo with its name, the FR / EN switch, and Riot's notice.
 */
export function AuthLogo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <AscendMark size={24} className="shrink-0" aria-hidden />
      <span className="keep-caps font-logo text-lg font-bold leading-none text-ink-hi">Ascend</span>
    </div>
  )
}

/** FR / EN before sign-in (the choice is kept by i18next in `nexusmind_lang`). A segmented control (V6). */
export function LangSwitch({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  const current = i18n.language?.startsWith('fr') ? 'fr' : 'en'
  return (
    <div role="radiogroup" aria-label={t('authV2.language')} className={cn('inline-flex rounded-md border border-rule-strong p-0.5', className)} data-testid="lang-switch">
      {(['fr', 'en'] as const).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={current === l} lang={l}
          onClick={() => { if (current !== l) void i18n.changeLanguage(l) }}
          className={cn('h-7 rounded px-3 text-xs font-semibold transition-colors duration-1',
            current === l ? 'bg-raised text-ink-hi' : 'text-ink-low hover:text-ink-hi')}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

/**
 * Riot's notice: one translated line (lot 3), then the official text, which stays in English in both languages
 * (R7 of docs/prod/DEMANDE_CLE_PROD.md).
 */
export function RiotNoticeLine({ className }: { className?: string }) {
  const { t, i18n } = useTranslation()
  return (
    <div className={cn('space-y-1 text-xs', className)}>
      {i18n.language?.startsWith('fr') && <p className="font-medium text-ink-low">{t('authV2.riotNotice')}</p>}
      <RiotLegalNotice className="text-[11px] text-ink-low/80" />
    </div>
  )
}
