import { useState, useEffect } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { ProfileStep } from './ProfileStep'
import { RiotConnectStep } from './RiotConnectStep'
import { AssessmentStep } from './AssessmentStep'
import { AccountPickerStep } from './AccountPickerStep'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import { SavedAccount } from '@/lib/ipc'
import { AuthLogo, LangSwitch, RiotNoticeLine } from '@/components/Cloud/AuthChrome'

type Flow = 'loading' | 'picker' | 'new-account'

/**
 * Onboarding, refonte v2 lot 3 (docs/design/refonte-ui/v2/6-onboarding-compte.png): the logo and FR / EN on top, the 3
 * steps in plain text (a check for a step done), one column of 560 px, Riot's notice at the bottom. No gradient, no
 * capitals (A-20). The flows stay: a saved account to reconnect, or profile → Riot account → initial assessment.
 */
export function OnboardingPage() {
  const { t } = useTranslation()
  const [flow, setFlow] = useState<Flow>('loading')
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([])
  const [currentStep, setCurrentStep] = useState(0)
  const [displayName, setDisplayName] = useState('')
  const [skipAssessment, setSkipAssessment] = useState(false)

  useEffect(() => {
    window.api.listSavedAccounts().then((accounts) => {
      if (accounts.length > 0) {
        setSavedAccounts(accounts)
        setFlow('picker')
      } else {
        setFlow('new-account')
      }
    }).catch(() => setFlow('new-account'))
  }, [])

  const steps = [
    t('onboarding.steps.profile'),
    t('onboarding.steps.connect'),
    t('onboarding.steps.assessment'),
  ]

  return (
    <div className="flex min-h-screen flex-col bg-ground px-6 py-8 sm:px-16" data-testid="onboarding">
      <header className="flex items-center justify-between">
        <AuthLogo />
        <LangSwitch />
      </header>

      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col py-12">
        {flow === 'loading' ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden />
            <span className="sr-only">{t('common.loading')}</span>
          </div>
        ) : flow === 'picker' ? (
          <AccountPickerStep
            accounts={savedAccounts}
            onNewAccount={() => { setFlow('new-account'); setCurrentStep(0) }}
          />
        ) : (
          <>
            {/* The 3 steps, in text: a check for a step done, the current one in the accent (only for the new-account flow). */}
            {!skipAssessment && (
              <ol className="mb-12 flex flex-wrap items-center gap-x-4 gap-y-2" aria-label={t('authV2.stepsLabel')} data-testid="onboarding-steps">
                {steps.map((step, idx) => {
                  const done = idx < currentStep
                  const active = idx === currentStep
                  return (
                    <li key={idx} className="flex items-center gap-4" aria-current={active ? 'step' : undefined}>
                      <span className="flex items-center gap-2">
                        <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border text-xs font-semibold tabular-nums',
                          done ? 'border-win text-win' : active ? 'border-brand bg-brand text-brand-on' : 'border-rule-strong text-ink-low')}>
                          {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : idx + 1}
                        </span>
                        <span className={cn('text-sm', active ? 'font-semibold text-ink-hi' : 'text-ink')}>
                          {step}{done && <span className="sr-only"> · {t('authV2.stepDone')}</span>}
                        </span>
                      </span>
                      {idx < steps.length - 1 && <span aria-hidden className="h-px w-6 bg-rule-strong" />}
                    </li>
                  )
                })}
              </ol>
            )}

            {currentStep === 0 && (
              <ProfileStep
                initialName={displayName}
                onNext={(name) => { setDisplayName(name); setCurrentStep(1) }}
              />
            )}
            {currentStep === 1 && (
              <RiotConnectStep
                displayName={displayName}
                onBack={() => setCurrentStep(0)}
                onNext={(isReturning) => {
                  if (isReturning) {
                    // Returning user — data is already loaded, go straight to app
                    setSkipAssessment(true)
                    // setUser was called inside RiotConnectStep, App.tsx will redirect
                  } else {
                    setCurrentStep(2)
                  }
                }}
              />
            )}
            {currentStep === 2 && <AssessmentStep />}
          </>
        )}
      </main>

      {/* R7: Riot's legal notice on the Riot account connection screen. */}
      <footer className="max-w-2xl"><RiotNoticeLine /></footer>
    </div>
  )
}
