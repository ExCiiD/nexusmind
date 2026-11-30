import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { RecorderStatus } from '@/components/Layout/RecorderStatus'
import { cn } from '@/lib/utils'

const STARTERS = ['noDeathNoVision', 'backBeforeSpawn', 'noTradeCooldowns'] as const

/**
 * The Dashboard before the first game (Lot 8, mock-up 32): three steps (play, review and note, follow your progress),
 * three starter goals and the empty frames of what will come. No figure is invented: nothing here reads a game.
 * Once the player has a game, the normal Dashboard takes over.
 */
export function FirstRunDashboard({ name }: { name: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const step = (n: number, when: string, title: string, body: string, foot: React.ReactNode, current = false) => (
    <section className={cn('flex min-h-[18rem] flex-col rounded-md border p-6', current ? 'border-brand bg-surface' : 'border-rule')} aria-label={title}>
      <div className="flex items-center gap-3 text-xs text-ink-low">
        <span className={cn('flex h-7 w-7 items-center justify-center rounded-full border text-[13px] font-semibold', current ? 'border-brand bg-brand text-brand-on' : 'border-rule-strong text-ink')}>{n}</span>
        <span className={current ? 'text-brand' : undefined}>{when}</span>
      </div>
      <h2 className="t-section mt-5">{title}</h2>
      <p className="mt-3 text-sm text-ink">{body}</p>
      <div className="mt-auto pt-5">{foot}</div>
    </section>
  )
  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <h1 className="t-page">{t('dashboard.title')}</h1>
        <p className="mt-3 text-lg font-medium text-ink-hi">{t('dashboard.firstRun.welcome', { name })}</p>
        <p className="mt-1 text-sm text-ink-low">{t('dashboard.firstRun.honest')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {step(1, t('dashboard.firstRun.s1.when'), t('dashboard.firstRun.s1.title'), t('dashboard.firstRun.s1.body'), <RecorderStatus />, true)}
        {step(2, t('dashboard.firstRun.s2.when'), t('dashboard.firstRun.s2.title'), t('dashboard.firstRun.s2.body'),
          <div className="flex items-center gap-3"><Button variant="outline" disabled>{t('dashboard.firstRun.s2.button')}</Button><span className="text-xs text-ink-low">{t('dashboard.firstRun.s2.after')}</span></div>)}
        {step(3, t('dashboard.firstRun.s3.when'), t('dashboard.firstRun.s3.title'), t('dashboard.firstRun.s3.body'),
          <Button onClick={() => navigate('/session')}>{t('dashboard.firstRun.s3.button')}</Button>)}
      </div>

      <section aria-label={t('dashboard.firstRun.starters.title')}>
        <h2 className="t-section">{t('dashboard.firstRun.starters.title')}</h2>
        <p className="mt-1 text-sm text-ink-low">{t('dashboard.firstRun.starters.hint')}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {STARTERS.map((k) => (
            <button key={k} type="button" onClick={() => navigate('/session', { state: { starterObjective: t(`dashboard.firstRun.starters.${k}`) } })}
              className="h-10 rounded-md border border-rule-strong px-4 text-sm font-medium text-ink-hi transition-colors duration-1 hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {t(`dashboard.firstRun.starters.${k}`)}
            </button>
          ))}
        </div>
      </section>

      <section aria-label={t('dashboard.firstRun.soon.title')} className="border-t border-rule pt-6">
        <h2 className="t-section">{t('dashboard.firstRun.soon.title')}</h2>
        <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
          {(['last', 'mistakes', 'progress'] as const).map((k) => (
            <div key={k} className="min-h-36 rounded-md border border-dashed border-rule-strong p-5">
              <p className="text-sm font-medium text-ink-hi">{t(`dashboard.firstRun.soon.${k}.title`)}</p>
              <p className="mt-1 text-xs text-ink-low">{t(`dashboard.firstRun.soon.${k}.when`)}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
