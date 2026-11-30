import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslation } from 'react-i18next'

interface ProfileStepProps {
  onNext: (displayName: string) => void
  /** The name typed before going back from the next step. */
  initialName?: string
}

/** Step 1 of the onboarding (refonte v2 lot 3): the display name, the principal button always active (an empty name is said). */
export function ProfileStep({ onNext, initialName = '' }: ProfileStepProps) {
  const { t } = useTranslation()
  const [name, setName] = useState(initialName)
  const [error, setError] = useState(false)

  const handleNext = () => {
    if (!name.trim()) { setError(true); return }
    onNext(name.trim())
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleNext() }} noValidate data-testid="profile-step">
      <h1 className="t-page">{t('profileStep.title')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink">{t('profileStep.subtitle')}</p>
      <div className="mt-8 space-y-2">
        <Label htmlFor="displayName">{t('profileStep.label')}</Label>
        <Input
          id="displayName"
          placeholder={t('profileStep.placeholder')}
          value={name}
          onChange={(e) => { setName(e.target.value); setError(false) }}
          aria-invalid={error || undefined}
          aria-describedby={error ? 'displayName-error' : undefined}
          className="h-11"
          autoFocus
        />
        {error && <p id="displayName-error" role="alert" className="text-xs font-medium text-fatale">{t('profileStep.error')}</p>}
      </div>
      <div className="mt-10 flex justify-end">
        <Button type="submit" className="h-11 w-[200px]">{t('profileStep.nextButton')}</Button>
      </div>
    </form>
  )
}
