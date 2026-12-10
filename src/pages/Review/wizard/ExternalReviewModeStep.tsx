import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Film, User, Youtube } from 'lucide-react'

interface Props {
  onCustom: () => void
  onYoutube: () => void
  onExternal: () => void
}

/** 07/12: three ways in — free review, a YouTube video, an outside player's game. One row each (the dialog is narrow). */
export function ExternalReviewModeStep({ onCustom, onYoutube, onExternal }: Props) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2 pt-2">
      <ModeRow icon={<Film className="h-5 w-5" aria-hidden />} title={t('externalReview.mode.custom')} desc={t('externalReview.mode.customDesc')} onClick={onCustom} />
      <ModeRow icon={<Youtube className="h-5 w-5" aria-hidden />} title={t('externalReview.mode.youtube')} desc={t('externalReview.mode.youtubeDesc')} onClick={onYoutube} />
      <ModeRow icon={<User className="h-5 w-5" aria-hidden />} title={t('externalReview.mode.player')} desc={t('externalReview.mode.playerDesc')} onClick={onExternal} />
    </div>
  )
}

function ModeRow({ icon, title, desc, onClick }: { icon: ReactNode; title: string; desc: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-3 rounded-xl border border-rule bg-raised p-3.5 text-left transition-colors hover:border-brand/60 hover:bg-brand/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand transition-colors group-hover:bg-brand/20">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink-hi">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-ink-low">{desc}</span>
      </span>
    </button>
  )
}
