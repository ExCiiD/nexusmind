import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n/config'
import { Check, RotateCcw, Eye, Upload, Trash2, Loader2 } from 'lucide-react'
import { Segmented } from '@/components/analyst/shared'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import { ThemeSection } from './ThemeSection'
import { useClockFormat } from '@/hooks/useClockFormat'
import { formatMinutes, type ClockMode } from '@/lib/clockFormat'
import { saveLocalImage, deleteLocalImage } from '@/lib/localImageStore'
import {
  BACKGROUND_IMAGES,
  BACKGROUND_IMAGE_IDS,
  DEFAULT_APPEARANCE,
  appearanceVars,
  applyAppearance,
  getStoredAppearance,
  getCustomImageUrl,
  setCustomImageUrl,
  CUSTOM_IMAGE_ID,
  type AppearancePrefs,
} from '@/lib/appearance'

/** Quick picks for the color filter / solid color — the native color input
 *  stays available for anything else. */
const COLOR_PRESETS = ['#D4A24C', '#C23B3B', '#4C9ED4', '#A24CD4', '#5FB89A', '#E07AA0', '#0D0A06', '#101826']

/** Panel fill presets: see-through, balanced, solid. */
const PANEL_PRESETS = [{ id: 'glass', value: 60 }, { id: 'balanced', value: 90 }, { id: 'solid', value: 100 }] as const

/**
 * Settings → Appearance: color theme + app background (image with a color
 * filter, or a plain color). Every change is applied to the whole app at
 * once — the page itself is the live preview — and mirrored in the small
 * preview tile for when the user is scrolled down in Settings.
 */
export function AppearanceCard() {
  const { t } = useTranslation()
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => getStoredAppearance())
  // Lot 25 (maquette v2/51-planning-4): 0-23 h or AM/PM, the language's by default.
  const clock = useClockFormat()
  const [customUrl, setCustomUrl] = useState<string | null>(() => getCustomImageUrl())
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  /** The picture is downscaled and kept in this device's IndexedDB only. */
  const onPickImage = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    setUploadError(false)
    try {
      const blob = await saveLocalImage(CUSTOM_IMAGE_ID, file)
      const prev = getCustomImageUrl()
      if (prev) URL.revokeObjectURL(prev)
      const url = URL.createObjectURL(blob)
      setCustomImageUrl(url)
      setCustomUrl(url)
      update({ mode: 'image', imageId: CUSTOM_IMAGE_ID, dim: 50 })
    } catch {
      setUploadError(true)
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }
  const removeImage = async () => {
    await deleteLocalImage(CUSTOM_IMAGE_ID).catch(() => {})
    const prev = getCustomImageUrl()
    if (prev) URL.revokeObjectURL(prev)
    setCustomImageUrl(null)
    setCustomUrl(null)
    if (prefs.imageId === CUSTOM_IMAGE_ID) update({ imageId: 'swirl', dim: BACKGROUND_IMAGES.swirl.dim })
  }
  const update = (patch: Partial<AppearancePrefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    applyAppearance(next)
  }
  const reset = () => {
    setPrefs(DEFAULT_APPEARANCE)
    applyAppearance(DEFAULT_APPEARANCE)
  }

  const row = (id: string, title: string, hint: string, control: ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-rule py-4">
      <div className="min-w-0 max-w-xl">
        <h3 id={`ap-${id}`} className="t-panel">{title}</h3>
        <p className="mt-0.5 text-sm text-ink-low">{hint}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
  const toggle = (id: string, on: boolean, onChange: (v: boolean) => void) => (
    <span className="flex items-center gap-3 text-sm text-ink">
      {on ? t('appearance.on') : t('appearance.off')}
      <Switch checked={on} onCheckedChange={onChange} aria-labelledby={`ap-${id}`} />
    </span>
  )

  return (
    <section aria-labelledby="ap-title">
      <h2 id="ap-title" className="t-section">{t('appearance.title')}</h2>
      <p className="mt-1 text-sm text-ink-low">{t('appearance.desc')}</p>

      <ThemeSection />

      <div className="mt-5 border-t border-rule">
        {row('density', t('appearance.density.title'), t('appearance.density.hint'),
          <Segmented label={t('appearance.density.title')} value={prefs.density} onChange={(density) => update({ density })}
            options={[{ id: 'comfortable', label: t('appearance.density.comfortable') }, { id: 'compact', label: t('appearance.density.compact') }]} />)}
        {row('motion', t('appearance.motion.title'), t('appearance.motion.hint'), toggle('motion', prefs.reducedMotion, (reducedMotion) => update({ reducedMotion })))}
        {row('glyphs', t('appearance.glyphs.title'), t('appearance.glyphs.hint'), toggle('glyphs', prefs.curveGlyphs, (curveGlyphs) => update({ curveGlyphs })))}
        {row('sound', t('appearance.sound.title'), t('appearance.sound.hint'), <span className="text-sm text-ink">{t('appearance.sound.off')}</span>)}
        {row('image', t('appearance.backgroundImage.title'), t('appearance.backgroundImage.hint'), toggle('image', prefs.imageOn, (imageOn) => update({ imageOn })))}

        {prefs.imageOn && (
          <div className="grid gap-5 border-b border-rule py-4 lg:grid-cols-[1fr_260px]">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="t-panel">{t('appearance.background')}</h3>
                <Segmented label={t('appearance.background')} value={prefs.mode} onChange={(mode) => update({ mode })}
                  options={[{ id: 'image', label: t('appearance.mode.image') }, { id: 'color', label: t('appearance.mode.color') }]} />
              </div>

              {prefs.mode === 'image' ? (
                <>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                    {BACKGROUND_IMAGE_IDS.map((id) => {
                      const active = prefs.imageId === id
                      return (
                        <button key={id} onClick={() => update({ imageId: id, dim: BACKGROUND_IMAGES[id].dim })}
                          className={cn('relative aspect-[4/3] overflow-hidden rounded-md border-2', active ? 'border-brand' : 'border-transparent hover:border-rule-strong')} title={t(`appearance.image.${id}`)}>
                          <img src={BACKGROUND_IMAGES[id].thumb} alt="" className="h-full w-full object-cover" />
                          <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-0.5 text-left text-xs font-medium text-white">{t(`appearance.image.${id}`)}</span>
                          {active && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-brand p-0.5 text-brand-on" />}
                        </button>
                      )
                    })}
                    {customUrl ? (
                      <button onClick={() => update({ imageId: CUSTOM_IMAGE_ID })} className={cn('relative aspect-[4/3] overflow-hidden rounded-md border-2', prefs.imageId === CUSTOM_IMAGE_ID ? 'border-brand' : 'border-transparent hover:border-rule-strong')} title={t('appearance.myImage')}>
                        <img src={customUrl} alt="" className="h-full w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-0.5 text-left text-xs font-medium text-white">{t('appearance.myImage')}</span>
                        {prefs.imageId === CUSTOM_IMAGE_ID && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-brand p-0.5 text-brand-on" />}
                      </button>
                    ) : (
                      <button onClick={() => fileInput.current?.click()} disabled={uploading}
                        className="flex aspect-[4/3] flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-rule-strong text-xs text-ink hover:border-brand hover:text-ink-hi">
                        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {t('appearance.addImage')}
                      </button>
                    )}
                  </div>
                  <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onPickImage(e.target.files?.[0])} />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-low">
                    <span>{t('appearance.localOnly')}</span>
                    {customUrl && (
                      <>
                        <button className="inline-flex items-center gap-1 underline hover:text-ink-hi" onClick={() => fileInput.current?.click()}><Upload className="h-3 w-3" />{t('appearance.replaceImage')}</button>
                        <button className="inline-flex items-center gap-1 underline hover:text-fatale" onClick={removeImage}><Trash2 className="h-3 w-3" />{t('appearance.removeImage')}</button>
                      </>
                    )}
                    {uploadError && <span className="text-fatale">{t('appearance.imageError')}</span>}
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between"><span className="text-sm font-semibold text-ink-hi">{t('appearance.filter')}</span><span className="text-sm tabular-nums text-ink-low">{prefs.tintStrength}%</span></div>
                    <ColorRow value={prefs.tintColor} onChange={(tintColor) => update({ tintColor, tintStrength: prefs.tintStrength || 50 })} />
                    <Slider value={[prefs.tintStrength]} min={0} max={100} step={1} onValueChange={([v]) => update({ tintStrength: v })} aria-label={t('appearance.filter')} />
                  </div>
                  <LabeledSlider label={t('appearance.dim')} value={prefs.dim} max={95} suffix="%" onChange={(dim) => update({ dim })} />
                  <LabeledSlider label={t('appearance.blur')} value={prefs.blur} max={16} suffix="px" onChange={(blur) => update({ blur })} />
                </>
              ) : (
                <div className="space-y-2">
                  <span className="text-sm font-semibold text-ink-hi">{t('appearance.solidColor')}</span>
                  <ColorRow value={prefs.solidColor} onChange={(solidColor) => update({ solidColor })} />
                  <p className="text-sm text-ink-low">{t('appearance.solidHint')}</p>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-hi">{t('appearance.panels')}</span>
                  <Segmented label={t('appearance.panels')} value={String(prefs.panelOpacity)} onChange={(v) => update({ panelOpacity: Number(v) })}
                    options={PANEL_PRESETS.map((pr) => ({ id: String(pr.value), label: t(`appearance.panelPreset.${pr.id}`) }))} />
                </div>
                <Slider value={[prefs.panelOpacity]} min={40} max={100} step={1} onValueChange={([v]) => update({ panelOpacity: v })} aria-label={t('appearance.panels')} />
                <p className="text-sm text-ink-low">{t('appearance.panelsHint', { value: prefs.panelOpacity })}</p>
              </div>
            </div>
            <PreviewTile prefs={prefs} />
          </div>
        )}

        {row('language', t('appearance.language.title'), t('appearance.language.hint'),
          <Segmented label={t('appearance.language.title')} value={i18n.language.startsWith('fr') ? 'fr' : 'en'} onChange={(l) => { void i18n.changeLanguage(l) }}
            options={[{ id: 'fr', label: 'Français' }, { id: 'en', label: 'English' }]} />)}
        {row('clock', t('appearance.clock.title'), t('appearance.clock.hint'),
          <div className="flex flex-col items-end gap-1" data-clock-format={clock.format}>
            <Segmented<ClockMode> label={t('appearance.clock.title')} value={clock.mode} onChange={(m) => clock.setFormat(m)}
              options={[{ id: '24h', label: t('appearance.clock.h24', { time: formatMinutes(19 * 60 + 30, '24h') }) }, { id: '12h', label: t('appearance.clock.h12', { time: formatMinutes(19 * 60 + 30, '12h') }) }]} />
            {clock.format === 'auto'
              ? <span className="text-xs text-ink-low">{t('appearance.clock.followsLanguage')}</span>
              : <button type="button" onClick={() => clock.setFormat('auto')} className="text-xs text-ink-low underline hover:text-ink-hi">{t('appearance.clock.useLanguage')}</button>}
          </div>)}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-sm text-ink-low">
        <span>{t('appearance.regionsGone')}</span>
        <button type="button" onClick={reset} className="inline-flex shrink-0 items-center gap-1.5 text-ink hover:text-ink-hi hover:underline"><RotateCcw className="h-3.5 w-3.5" />{t('appearance.reset')}</button>
      </div>
    </section>
  )
}

/** Quick picks plus the native colour input, for the background filter and the solid colour. */
function ColorRow({ value, onChange, presets = COLOR_PRESETS }: { value: string; onChange: (hex: string) => void; presets?: readonly string[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {presets.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={cn('h-6 w-6 rounded-full border-2 transition-transform hover:scale-110', value.toLowerCase() === c.toLowerCase() ? 'border-ink-hi' : 'border-rule')}
          style={{ backgroundColor: c }}
          aria-label={c}
        />
      ))}
      <label className="relative ml-1 flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-rule px-2 font-mono text-[11px] text-ink">
        <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: value }} />
        {value.toUpperCase()}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
    </div>
  )
}

function LabeledSlider({ label, value, max, suffix, onChange }: { label: string; value: number; max: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-hextech-text-bright">{label}</span>
        <span className="font-mono text-[11px] text-hextech-text-dim">{value}{suffix}</span>
      </div>
      <Slider value={[value]} min={0} max={max} step={1} onValueChange={([v]) => onChange(v)} aria-label={label} />
    </div>
  )
}

/** Miniature of the app (sidebar + a few cards) painted with the same
 *  CSS variables and layers as the real background. */
function PreviewTile({ prefs }: { prefs: AppearancePrefs }) {
  const { t } = useTranslation()
  const vars = appearanceVars(prefs) as CSSProperties
  return (
    <div className="space-y-1.5">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-hextech-text-dim">
        <Eye className="h-3.5 w-3.5" /> {t('appearance.preview')}
      </h4>
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-hextech-border-dim" style={{ ...vars, backgroundColor: 'var(--app-bg-color)' }}>
        <div
          className="absolute inset-0 scale-105 bg-cover bg-center"
          style={{ backgroundImage: 'var(--app-bg-image)', filter: 'blur(calc(var(--app-bg-blur) / 3)) brightness(var(--app-bg-brightness))' }}
        />
        <div className="absolute inset-0" style={{ backgroundColor: 'var(--app-bg-tint)', opacity: 'var(--app-bg-tint-opacity)' as any, mixBlendMode: 'color' }} />
        <div className="absolute inset-0 flex gap-1.5 p-1.5">
          <div className="w-1/4 space-y-1 rounded-md bg-hextech-dark p-1.5">
            <div className="h-2 w-3/4 rounded bg-hextech-gold/70" />
            {[0, 1, 2, 3, 4].map((i) => <div key={i} className={cn('h-1.5 rounded', i === 0 ? 'bg-hextech-gold/40' : 'bg-hextech-text-dim/40')} />)}
          </div>
          <div className="flex-1 space-y-1.5">
            <div className="h-2.5 w-1/2 rounded bg-hextech-text-bright/70" />
            <div className="h-10 rounded-md border border-hextech-border-dim/70 panel-surface" />
            <div className="grid grid-cols-3 gap-1">
              {[0, 1, 2].map((i) => <div key={i} className="h-7 rounded-md border border-hextech-border-dim/70 panel-surface" />)}
            </div>
            <div className="h-12 rounded-md border border-hextech-border-dim/70 panel-surface" />
          </div>
        </div>
      </div>
      <p className="text-[11px] text-hextech-text-dim">{t('appearance.liveHint')}</p>
    </div>
  )
}
