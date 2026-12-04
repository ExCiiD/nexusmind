/**
 * Espace d'équipe → "Apparence des cartes": the line pattern of the player
 * cards and the same filters as Settings → Appearance (colour filter, blur,
 * dark ↔ light). The cards on screen follow every change at once.
 * Lot 9 (30/11): 19 patterns, the frame of my own card among the ones I hold, and my rank's proposed tint.
 */
import { Switch } from '@/components/ui/switch'
import { useTeamAuraShown } from './LobbyFlames'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock, Palette, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import {
  CARD_ART_BACKGROUNDS, CARD_BACKGROUNDS, CARD_LOOK_LIMITS, CARD_TRIMS, DEFAULT_FRAMES, CARD_PATTERN_OPACITY, DEFAULT_CARD_LOOK, TRIM_STYLES, artBackgroundLevel,
  cardLookStyle, trimLevel, trimStyleOf, type CardArtBackgroundId, type CardBackgroundId, type CardLook,
} from '@/lib/cardLookCore'
import { BACKGROUND_ART_URLS, RENDER_BLEND } from './cardArt'
import { useUserStore } from '@/store/useUserStore'
import { tierProgress } from '@/lib/profile'
import { CARD_PATTERN_URLS, scratchesUrl, useCardLook } from './cardBackgrounds'
import { RANK_TINTS, RANK_TINT_STRENGTH, type CardFrameId } from '@/lib/cardFrameCore'
import { DefaultFrame } from './CardFrame'

const TINTS = ['#3EC2D4', '#D4A24C', '#E0473A', '#4FBF8F', '#A97BF0', '#E07AA0']

/** A small card back with the pattern and the look, as on the cards. */
export function CardPatternThumb({ id, look, className }: { id: CardBackgroundId; look: CardLook; className?: string }) {
  const s = cardLookStyle(look, 0.5)
  return (
    <span className={cn('relative block overflow-hidden rounded-md bg-[#120b19]', className)}>
      <span className="absolute inset-0" style={{ filter: s.filter }}>
        <span className="absolute inset-0 bg-[radial-gradient(130%_80%_at_50%_0%,#432a5e_0%,#1f1430_48%,#0c0812_100%)]" />
        <span className="absolute inset-[-6%]" style={{ opacity: Math.min(1, CARD_PATTERN_OPACITY[id] * 3), backgroundImage: `url("${CARD_PATTERN_URLS[id]}")`, backgroundSize: '135% auto', backgroundPosition: '30% 40%' }} />
        <span className="absolute inset-[-6%] opacity-50" style={{ backgroundImage: `url("${scratchesUrl}")`, backgroundSize: '120% auto' }} />
      </span>
      {s.tint && <span className="absolute inset-0" style={{ background: s.tint.color, opacity: s.tint.opacity, mixBlendMode: 'color' }} />}
      <span className="absolute inset-[4%] rounded-[2px] border border-[#E4C285]/45" />
    </span>
  )
}

/** A small card back with one of the user's backgrounds (DECISIONS 04/12). */
function ArtBackgroundThumb({ id, className }: { id: CardArtBackgroundId; className?: string }) {
  return (
    <span className={cn('relative block overflow-hidden rounded-md bg-[#120b19]', className)}>
      <span className="absolute inset-0 bg-[radial-gradient(130%_80%_at_50%_0%,#432a5e_0%,#1f1430_48%,#0c0812_100%)]" />
      <span className="absolute inset-0" style={{ opacity: 0.55, backgroundImage: `url("${BACKGROUND_ART_URLS[id]}")`, backgroundSize: 'cover', backgroundPosition: 'center', mixBlendMode: RENDER_BLEND }} />
    </span>
  )
}

/** A locked option: the padlock and the level it opens at (like the profile icons). */
function Locked({ level }: { level: number }) {
  const { t } = useTranslation()
  return (
    <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 rounded-md bg-black/60 text-[10px] font-semibold text-white" aria-hidden>
      <Lock className="h-3.5 w-3.5" />{t('team.cardLook.level', { level })}
    </span>
  )
}

function LabeledSlider({ label, value, min, max, suffix, onChange }: { label: string; value: number; min: number; max: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-hextech-text-bright">{label}</span>
        <span className="font-mono text-[11px] text-hextech-text-dim">{value > 0 && min < 0 ? '+' : ''}{value}{suffix}</span>
      </div>
      <Slider value={[value]} min={min} max={max} step={1} onValueChange={([v]) => onChange(v)} aria-label={label} />
    </div>
  )
}

/** `myFrames`: the frames I hold, highest first; `rankTier`: my Solo/Duo tier (IRON … CHALLENGER), for the proposed tint. */
export function CardLookButton({ rankTier = null }: { /** Kept for the callers: the status frames are no longer drawn (Lot 18). */ myFrames?: CardFrameId[]; rankTier?: string | null }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [look, update] = useCardLook()
  const [auraShown, setAuraShown] = useTeamAuraShown()
  const rankTint = rankTier ? RANK_TINTS[rankTier.toUpperCase()] ?? null : null
  // DECISIONS 04/12: the new liserés and backgrounds open with the Ascend level (the classic ones stay free).
  const xp = useUserStore((st) => st.user?.xp ?? 0)
  const level = tierProgress(xp).level
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Palette className="mr-1.5 h-3.5 w-3.5" />
        {t('team.cardLook.button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[94vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('team.cardLook.title')}</DialogTitle>
            <DialogDescription>{t('team.cardLook.desc')}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 md:grid-cols-2">
          <section>
            <h4 className="mb-2 text-[13px] font-semibold text-ink-hi">{t('team.cardLook.pattern')}</h4>
            <div role="radiogroup" aria-label={t('team.cardLook.pattern')} className="max-h-[38vh] space-y-3 overflow-y-auto pr-1" data-testid="look-backgrounds">
              <div className="grid grid-cols-5 gap-1.5">
                {CARD_BACKGROUNDS.map((id) => {
                  const on = !look.artBackground && look.background === id
                  return (
                    <button key={id} type="button" role="radio" aria-checked={on} title={t(`team.cardLook.patterns.${id}`)} onClick={() => update({ background: id, artBackground: null })}
                      className={cn('rounded-lg border-2 p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', on ? 'border-hextech-gold' : 'border-transparent hover:border-hextech-border')}>
                      <CardPatternThumb id={id} look={{ ...look, blur: 0 }} className="aspect-[4/7] w-full" />
                      <span className="mt-0.5 block truncate text-center text-[10px] text-hextech-text">{t(`team.cardLook.patterns.${id}`)}</span>
                    </button>
                  )
                })}
              </div>
              <p className="text-xs font-semibold text-ink">{t('team.cardLook.artBackgrounds')}</p>
              <div className="grid grid-cols-5 gap-1.5">
                {CARD_ART_BACKGROUNDS.map((id) => {
                  const need = artBackgroundLevel(id)
                  const locked = level < need
                  const on = look.artBackground === id
                  return (
                    <button key={id} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => update({ artBackground: id })}
                      title={locked ? t('team.cardLook.lockedAt', { level: need }) : t(`team.cardLook.art.${id.replace(/-\d+$/, '')}`)}
                      className={cn('rounded-lg border-2 p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:cursor-not-allowed', on ? 'border-hextech-gold' : 'border-transparent hover:border-hextech-border')}>
                      <span className="relative block"><ArtBackgroundThumb id={id} className="aspect-[4/7] w-full" />{locked && <Locked level={need} />}</span>
                      <span className="mt-0.5 block truncate text-center text-[10px] text-hextech-text">{t(`team.cardLook.art.${id.replace(/-\d+$/, '')}`)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          <section>
            <h4 className="mb-1 text-[13px] font-semibold text-ink-hi">{t('team.cardLook.defaultFrame.title')}</h4>
            <p className="mb-2 text-xs text-ink-low">{t('team.cardLook.defaultFrame.hint')}</p>
            <div role="radiogroup" aria-label={t('team.cardLook.defaultFrame.title')} className="max-h-[34vh] space-y-2 overflow-y-auto pr-1" data-testid="look-trims">
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_FRAMES.map((id) => {
                  const on = !look.trim && look.defaultFrame === id
                  return (
                    <button key={id} type="button" role="radio" aria-checked={on} onClick={() => update({ defaultFrame: id, trim: null })}
                      className={cn('flex w-[3.6rem] flex-col items-center gap-0.5 rounded-lg border-2 p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'border-brand' : 'border-transparent hover:border-rule-strong')}>
                      <span className="relative block aspect-[4/7] w-full overflow-hidden rounded-[3px] bg-[#120b19]"><DefaultFrame frame={id} /></span>
                      <span className="w-full truncate text-center text-[10px] text-ink">{t(`team.cardLook.defaultFrame.${id}`)}</span>
                    </button>
                  )
                })}
              </div>
              {TRIM_STYLES.slice().sort((x, y) => trimLevel(`${x}-1`) - trimLevel(`${y}-1`)).map((style) => {
                const need = trimLevel(`${style}-1`)
                const locked = level < need
                return (
                  <div key={style}>
                    <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                      {t(`team.cardLook.trimStyles.${style}`)}
                      <span className={cn('font-normal', locked ? 'text-grave' : 'text-ink-low')}>{need > 1 ? t('team.cardLook.level', { level: need }) : t('team.cardLook.free')}</span>
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {CARD_TRIMS.filter((id) => trimStyleOf(id) === style).map((id) => {
                        const on = look.trim === id
                        return (
                          <button key={id} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => update({ trim: id })}
                            aria-label={`${t(`team.cardLook.trimStyles.${style}`)} ${id.split('-').pop()}`} title={locked ? t('team.cardLook.lockedAt', { level: need }) : undefined}
                            className={cn('w-[3.6rem] rounded-lg border-2 p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:cursor-not-allowed', on ? 'border-brand' : 'border-transparent hover:border-rule-strong')}>
                            <span className="relative block aspect-[4/7] w-full overflow-hidden rounded-[3px] bg-[#120b19]"><DefaultFrame frame="asiatique" trim={id} />{locked && <Locked level={need} />}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
          </div>

          <section className="space-y-2 rounded-lg border border-hextech-border-dim p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-hextech-text-bright">{t('team.cardLook.filter')}</span>
              <span className="font-mono text-[11px] text-hextech-text-dim">{look.tintStrength}%</span>
            </div>
            {rankTint && (
              <button type="button" onClick={() => update({ tintColor: rankTint, tintStrength: RANK_TINT_STRENGTH })}
                className="flex min-h-8 items-center gap-2 rounded-md border border-rule px-2.5 text-xs font-medium text-ink-hi hover:bg-raised" data-testid="rank-tint">
                <span className="h-3.5 w-3.5 rounded-full" style={{ background: rankTint }} aria-hidden />
                {t('team.cardLook.rankTint', { rank: t(`team.cardLook.ranks.${rankTier!.toUpperCase()}`) })}
              </button>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {TINTS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => update({ tintColor: c, tintStrength: look.tintStrength || 50 })}
                  className={cn('h-6 w-6 rounded-full border-2', look.tintColor === c && look.tintStrength > 0 ? 'border-white' : 'border-transparent')}
                  style={{ background: c }}
                />
              ))}
              <label className="relative ml-1 flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-hextech-border-dim px-2 font-mono text-[11px] text-hextech-text">
                <span className="h-3 w-3 rounded-sm" style={{ background: look.tintColor }} />
                {look.tintColor}
                <input
                  type="color"
                  value={look.tintColor.toLowerCase()}
                  onChange={(e) => update({ tintColor: e.target.value, tintStrength: look.tintStrength || 50 })}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label={t('team.cardLook.filterColor')}
                />
              </label>
            </div>
            <Slider value={[look.tintStrength]} min={0} max={100} step={1} onValueChange={([v]) => update({ tintStrength: v })} aria-label={t('team.cardLook.filter')} />
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            <LabeledSlider label={t('team.cardLook.light')} value={look.light} min={-CARD_LOOK_LIMITS.light} max={CARD_LOOK_LIMITS.light} suffix="" onChange={(light) => update({ light })} />
            <LabeledSlider label={t('team.cardLook.blur')} value={look.blur} min={0} max={CARD_LOOK_LIMITS.blur} suffix="px" onChange={(blur) => update({ blur })} />
          </div>
          <p className="-mt-2 text-[11px] text-hextech-text-dim">{t('team.cardLook.hint')}</p>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-hextech-border-dim p-3">
            <span>
              <span id="team-aura-label" className="block text-xs font-medium text-hextech-text-bright">{t('team.cardLook.teamAura')}</span>
              <span className="block text-[11px] text-hextech-text-dim">{t('team.cardLook.teamAuraHint')}</span>
            </span>
            <Switch checked={auraShown} onCheckedChange={setAuraShown} aria-labelledby="team-aura-label" data-testid="team-aura-switch" />
          </div>

          <div className="flex justify-end">
            <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-hextech-text-dim" onClick={() => update(DEFAULT_CARD_LOOK)}>
              <RotateCcw className="h-3.5 w-3.5" />
              {t('team.cardLook.reset')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
