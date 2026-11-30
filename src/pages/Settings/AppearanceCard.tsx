import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n/config'
import { Check, RotateCcw, Eye, Upload, Trash2, Loader2 } from 'lucide-react'
import { Segmented } from '@/components/analyst/shared'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import { applyTheme, getStoredTheme, getCustomPalette, saveCustomPalette, resolveTheme, COLOR_THEMES, DEFAULT_CUSTOM_PALETTE, type ColorTheme, type CustomPalette } from '@/lib/theme'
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

const THEME_IDS = COLOR_THEMES.filter((id): id is Exclude<ColorTheme, 'custom'> => id !== 'custom')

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
  const [theme, setTheme] = useState<ColorTheme>(() => getStoredTheme())
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => getStoredAppearance())
  const [palette, setPalette] = useState<CustomPalette>(() => getCustomPalette())
  const [customUrl, setCustomUrl] = useState<string | null>(() => getCustomImageUrl())
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const chooseTheme = (id: ColorTheme) => {
    applyTheme(id, palette)
    setTheme(id)
  }
  const updatePalette = (patch: Partial<CustomPalette>) => {
    const next = { ...palette, ...patch }
    setPalette(next)
    saveCustomPalette(next)
    applyTheme('custom', next)
    setTheme('custom')
  }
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

      {/* ── Theme: a real preview of each (annotated line, curve, button) ── */}
      <div className="mt-5">
        <h3 className="t-panel mb-2">{t('appearance.themes')}</h3>
        <div role="radiogroup" aria-label={t('appearance.themes')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {THEME_IDS.map((id) => {
            const active = theme === id
            const { ground, accent, text, fatale } = resolveTheme(id).tokens
            return (
              <button key={id} type="button" role="radio" aria-checked={active} onClick={() => chooseTheme(id)}
                className={cn('rounded-lg border p-2 text-left transition-colors duration-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', active ? 'border-brand' : 'border-rule hover:border-rule-strong')}>
                <div className="rounded-md p-2.5" style={{ backgroundColor: ground, color: text }}>
                  <div className="flex items-baseline gap-2 text-[12px] tabular-nums">
                    <span style={{ opacity: 0.75 }}>14:22</span><span className="font-bold" style={{ color: fatale }}>??</span><span>{t('appearance.sampleMoment')}</span><span className="ml-auto font-semibold">{'\u2212'}1&nbsp;120&nbsp;g</span>
                  </div>
                  <svg viewBox="0 0 120 24" className="mt-1.5 h-6 w-full" aria-hidden><polyline points="0,14 25,8 50,18 75,9 120,6" fill="none" stroke={text} strokeWidth="1.5" /></svg>
                </div>
                <div className="mt-2 flex items-center gap-2 px-0.5">
                  <span className="rounded-md px-2.5 py-1 text-xs font-semibold" style={{ backgroundColor: accent, color: ground }}>{t('appearance.sampleButton')}</span>
                  <span className="text-sm font-semibold text-ink-hi">{t(`appearance.theme.${id}.label`)}{active && <span className="ml-1 font-normal text-ink-low">· {t('appearance.chosen')}</span>}</span>
                </div>
              </button>
            )
          })}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-sm text-ink-low">
          <span>{t('appearance.customHint')}</span>
          <button type="button" onClick={() => chooseTheme('custom')} className={cn('shrink-0 font-medium hover:text-ink-hi hover:underline', theme === 'custom' ? 'text-brand' : 'text-ink')}>{t('appearance.theme.custom.label')}</button>
        </div>
        {theme === 'custom' && <CustomTheme palette={palette} onChange={updatePalette} onReset={() => updatePalette(DEFAULT_CUSTOM_PALETTE)} />}
      </div>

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

/** A free colour: the system colour picker (any colour) and a hex field that takes what is typed or pasted. */
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value)
  const [prev, setPrev] = useState(value)
  if (value !== prev) { setPrev(value); setText(value) }
  const valid = /^#[0-9a-f]{6}$/i.test(text)
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-semibold text-ink-hi">{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded-md border border-rule-strong bg-transparent p-0.5" />
        <input
          type="text" aria-label={`${label} (hex)`} value={text} maxLength={7} spellCheck={false}
          onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setText(v); if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toUpperCase()) }}
          className={cn('h-9 w-28 rounded-md border bg-transparent px-2 font-mono text-[13px] uppercase text-ink-hi', valid ? 'border-rule-strong' : 'border-fatale')}
        />
      </div>
    </div>
  )
}

/** The custom theme (Thèmes v3): three free colours, a live mini-shell, what the derivation adjusted and warned about. */
function CustomTheme({ palette, onChange, onReset }: { palette: CustomPalette; onChange: (patch: Partial<CustomPalette>) => void; onReset: () => void }) {
  const { t } = useTranslation()
  const { tokens: k, polarity, adjusted, warnings } = resolveTheme('custom', palette)
  const say = (code: string): string => {
    const p = code.split(':')
    switch (p[0]) {
      case 'bg': return t(p[1] === 'darkened' ? 'appearance.custom.adj.bgDark' : 'appearance.custom.adj.bgLight', { from: p[2], to: p[3] })
      case 'primary': return t('appearance.custom.adj.primary', { from: p[1], to: p[2] })
      case 'secondary': return t('appearance.custom.adj.secondary', { from: p[1], to: p[2] })
      case 'near': return t('appearance.custom.warn.near', { which: t(`appearance.custom.${p[1] === 'primary' ? 'accent' : 'secondary'}`).toLowerCase(), data: t(`appearance.custom.warn.${p[2]}`) })
      case 'bgHue': return t('appearance.custom.warn.bgHue', { data: t(`appearance.custom.warn.${p[1]}`) })
      default: return t('appearance.custom.warn.text')
    }
  }
  return (
    <div className="mt-3 grid gap-5 border-t border-rule pt-3 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <ColorField label={t('appearance.custom.base')} value={palette.base} onChange={(base) => onChange({ base })} />
          <ColorField label={t('appearance.custom.accent')} value={palette.accent} onChange={(accent) => onChange({ accent })} />
          <ColorField label={t('appearance.custom.secondary')} value={palette.secondary} onChange={(secondary) => onChange({ secondary })} />
        </div>
        <p className="text-sm text-ink-low">{t('appearance.custom.hint')}{' '}<button type="button" className="underline hover:text-ink-hi" onClick={onReset}>{t('appearance.custom.reset')}</button></p>
        {(adjusted.length > 0 || warnings.length > 0) && (
          <ul className="space-y-1 text-sm" aria-live="polite">
            {adjusted.map((a) => <li key={a} className="text-ink">{say(a)}</li>)}
            {warnings.map((w) => <li key={w} className="text-grave"><span aria-hidden>! </span>{say(w)}</li>)}
          </ul>
        )}
      </div>
      {/* Live mini-shell: the sidebar (active item, badge) and the top of a page, in the derived colours. */}
      <div aria-hidden className="flex h-44 overflow-hidden rounded-md border" style={{ borderColor: k.rule, backgroundColor: k.ground, color: k.text }}>
        <div className="flex w-24 flex-col gap-1 p-2 text-[11px]" style={{ backgroundColor: k.sidebar }}>
          <span className="rounded px-1.5 py-0.5" style={{ color: k.text }}>{t('nav.dashboard')}</span>
          <span className="relative rounded px-1.5 py-0.5 font-semibold" style={{ backgroundColor: k.sidebarActive, color: k.sidebarActiveText }}><span className="absolute inset-y-0.5 left-0 w-0.5 rounded-full" style={{ backgroundColor: k.accent }} />{t('nav.history')}</span>
          <span className="flex justify-between rounded px-1.5 py-0.5" style={{ backgroundColor: k.sidebarHover }}>{t('nav.review')}<span style={{ color: k.secondary }}>2</span></span>
        </div>
        <div className="min-w-0 flex-1 space-y-2 p-3 text-[11px]">
          <div className="text-sm font-semibold" style={{ color: k.textHi }}>{t('dashboard.title')}</div>
          <div className="rounded p-2" style={{ backgroundColor: k.surface }}>
            <div className="flex items-baseline gap-2"><span style={{ color: k.textLow }}>14:22</span><span className="font-bold" style={{ color: k.fatale }}>??</span><span className="truncate">{t('appearance.sampleMoment')}</span></div>
            <div className="mt-1 flex gap-2"><span style={{ color: k.win }}>V</span><span style={{ color: k.blue }}>{polarity}</span><span style={{ color: k.secondary }}>{t('appearance.custom.link')}</span></div>
          </div>
          <span className="inline-block rounded px-2.5 py-1 font-semibold" style={{ backgroundColor: k.accent, color: k.onAccent }}>{t('appearance.sampleButton')}</span>
        </div>
      </div>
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
