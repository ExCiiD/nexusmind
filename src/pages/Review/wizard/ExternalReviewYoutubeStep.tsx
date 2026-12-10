import { useTranslation } from 'react-i18next'
import { Link2, User } from 'lucide-react'
import { ExternalReviewCustomStep } from './ExternalReviewCustomStep'
import type { WizardState } from '../ExternalReviewWizard'
import { formatClock, parseYouTubeUrl } from '@/lib/youtubeEmbed'
import '@/components/ui/game-controls.css'

interface Props {
  state: WizardState
  onChange: (partial: Partial<WizardState>) => void
  creating: boolean
  onCreate: () => void
  /** Optional: pick an outside player's Riot game too (the link is kept). */
  onLinkGame: () => void
}

/**
 * 07/12 (user: « faire une review externe avec un lien URL YouTube »): a YouTube link (watch, youtu.be, shorts, live,
 * any `t=`), checked by src/lib/youtubeEmbed.ts, with its thumbnail (i.ytimg.com, already allowed by the CSP img-src).
 * Then the free review's title, objective and KPI fields.
 */
export function ExternalReviewYoutubeStep({ state, onChange, creating, onCreate, onLinkGame }: Props) {
  const { t } = useTranslation()
  const raw = state.youtubeUrl.trim()
  const yt = parseYouTubeUrl(raw)
  const bad = !!raw && !yt

  const lead = (
    <div className="space-y-2">
      <label htmlFor="ext-review-yt" className="text-xs font-medium uppercase tracking-wider text-ink-low">{t('externalReview.youtube.link')}</label>
      <input
        id="ext-review-yt"
        autoFocus
        type="url"
        inputMode="url"
        value={state.youtubeUrl}
        onChange={(e) => onChange({ youtubeUrl: e.target.value })}
        placeholder="https://www.youtube.com/watch?v=…"
        aria-invalid={bad || undefined}
        aria-describedby="ext-review-yt-state"
        className="w-full rounded-md border border-rule bg-raised px-3 py-2 text-sm text-ink placeholder:text-ink-low/50 focus:border-brand focus:outline-none aria-[invalid=true]:border-grave"
      />
      <div id="ext-review-yt-state" aria-live="polite">
        {yt ? (
          <div className="flex items-center gap-3 rounded-lg border border-rule bg-ground/60 p-2">
            <img src={`https://i.ytimg.com/vi/${encodeURIComponent(yt.id)}/mqdefault.jpg`} alt="" width={96} height={54} className="h-[54px] w-24 shrink-0 rounded object-cover" />
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-win">{t('externalReview.youtube.ok')}</p>
              <p className="mt-0.5 truncate font-mono text-ink-low">
                {yt.id}{yt.start ? ` · ${t('externalReview.youtube.startsAt', { time: formatClock(yt.start) })}` : ''}
              </p>
            </div>
          </div>
        ) : bad ? (
          <p className="text-[11px] font-medium text-grave">{t('externalReview.youtube.invalid')}</p>
        ) : (
          <p className="text-[11px] text-ink-low">{t('externalReview.youtube.hint')}</p>
        )}
      </div>
      <button type="button" onClick={onLinkGame} disabled={!yt}
        className="gc-chip disabled:cursor-not-allowed" title={t('externalReview.youtube.linkGameHint')}>
        <User className="h-3.5 w-3.5" aria-hidden /><Link2 className="h-3 w-3" aria-hidden />{t('externalReview.youtube.linkGame')}
      </button>
    </div>
  )

  return <ExternalReviewCustomStep state={state} onChange={onChange} creating={creating} onCreate={onCreate} lead={lead} canCreate={!!yt} />
}
