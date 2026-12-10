import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Check, Copy, Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import { applyTheme, customPage, getCustomDraft, getStoredTheme, saveCustomDraft, PALETTES, type ColorTheme } from '@/lib/theme'
import { checkTokens, decodeShare, deriveCustom, encodeShare, fixCustom, fixKeyFor, isHex, type CustomInput, type CustomKey, type PairCheck, type ThemeTokens } from '@/lib/themeV4'

/**
 * Settings › Apparence › theme (Lot 17, DIRECTION « Lot 17 »): the gallery of the 14 palettes with a mini preview of each, the
 * custom theme from separate pickers (sidebar, app background, text, cards, accent, optional borders), the live APCA check of the
 * 13 pairs with « Corriger », and ASC1- share codes. Nothing is ever refused: while the custom theme has a warning the app stays in
 * the last readable theme (only the preview wears the draft); « Appliquer quand même » applies it to the whole app.
 */
export function ThemeSection() {
  const { t } = useTranslation()
  const [theme, setTheme] = useState<ColorTheme>(() => getStoredTheme())
  const [draft, setDraft] = useState<CustomInput>(() => getCustomDraft())
  const [editing, setEditing] = useState<boolean>(() => getStoredTheme() === 'custom')
  const [forced, setForced] = useState(false)
  const [code, setCode] = useState('')
  const [codeMsg, setCodeMsg] = useState<'copied' | 'bad' | 'imported' | null>(null)

  const draftTokens = useMemo(() => deriveCustom(draft, customPage(draft)), [draft])
  const checks = useMemo(() => checkTokens(draftTokens), [draftTokens])
  const failing = checks.filter((c) => !c.ok)
  const readable = failing.length === 0
  const paletteTokens = (id: ColorTheme) => PALETTES.find((p) => p.id === id)?.tokens
  const previewTokens: ThemeTokens = editing ? draftTokens : paletteTokens(theme) ?? draftTokens

  const choose = (id: Exclude<ColorTheme, 'custom'>) => {
    applyTheme(id)
    setTheme(id)
    setEditing(false)
  }
  const openCustom = () => {
    setEditing(true)
    if (readable || forced) { applyTheme('custom', draft); setTheme('custom') }
  }
  const edit = (next: CustomInput) => {
    setDraft(next)
    saveCustomDraft(next)
    setEditing(true)
    const ok = checkTokens(deriveCustom(next, customPage(next))).every((c) => c.ok)
    // The app wears the draft only when it reads (or when the player chose to apply it anyway): otherwise it keeps the last readable theme.
    if (ok || forced) { applyTheme('custom', next); setTheme('custom') }
  }
  const applyAnyway = () => { setForced(true); applyTheme('custom', draft); setTheme('custom') }
  const fix = (c: PairCheck) => edit(fixCustom(draft, fixKeyFor(c.id, draft)))
  const setKey = (k: CustomKey, v: string) => edit({ ...draft, [k]: v })

  const copy = async () => {
    const c = encodeShare(draft)
    setCode(c)
    try { await navigator.clipboard.writeText(c); setCodeMsg('copied') } catch { setCodeMsg('copied') }
  }
  const importCode = () => {
    const d = decodeShare(code)
    if (!d) { setCodeMsg('bad'); return }
    setForced(false)
    edit(d)
    setCodeMsg('imported')
  }

  const pairLabel = (id: PairCheck['id']) => t(`appearance.v4.pair.${id}`)

  return (
    <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px] xl:grid-cols-[minmax(0,1fr)_340px] 2xl:grid-cols-[minmax(0,1fr)_560px]">
      <div className="min-w-0 space-y-5">
        <div>
          <h3 className="t-panel mb-2">{t('appearance.themes')}</h3>
          <div role="radiogroup" aria-label={t('appearance.themes')} className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-4">
            {PALETTES.map((p) => {
              const active = !editing && theme === p.id
              return (
                <button key={p.id} type="button" role="radio" aria-checked={active} onClick={() => choose(p.id)} title={`${p.name} · ${p.origin} (${p.licence})`}
                  className={cn('rounded-lg border p-1.5 text-left transition-colors duration-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', active ? 'border-brand' : 'border-rule hover:border-rule-strong')}>
                  <MiniShell k={p.tokens} />
                  <div className="mt-1.5 flex items-center gap-1.5 px-0.5 text-sm font-semibold text-ink-hi"><span className="min-w-0 truncate">{p.name}</span>{active && <Check className="h-3.5 w-3.5 shrink-0 text-brand" aria-label={t('appearance.chosen')} />}</div>
                </button>
              )
            })}
            <button type="button" role="radio" aria-checked={editing} onClick={openCustom}
              className={cn('rounded-lg border p-1.5 text-left transition-colors duration-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', editing ? 'border-brand' : 'border-rule hover:border-rule-strong')}>
              <MiniShell k={draftTokens} />
              <div className="mt-1.5 flex items-center gap-1.5 px-0.5 text-sm font-semibold text-ink-hi"><span className="min-w-0 truncate">{t('appearance.v4.yours')}</span>{editing && !readable && <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-grave" aria-label={t('appearance.v4.warnIcon')} />}</div>
            </button>
          </div>
        </div>

        {editing && (
          <div className="space-y-4 border-t border-rule pt-4">
            <h3 className="t-panel">{t('appearance.v4.editorTitle')}</h3>
            <p className="text-sm text-ink-low">{t('appearance.v4.editorHint')}</p>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <ColorField label={t('appearance.v4.sidebar')} value={draft.sidebar} onChange={(v) => setKey('sidebar', v)} />
              <ColorField label={t('appearance.v4.ground')} value={draft.ground} onChange={(v) => setKey('ground', v)} />
              {draft.textAuto
                ? <AutoField label={t('appearance.v4.text')} hint={t('appearance.v4.textAutoHint')} swatch={draftTokens.text} pickLabel={t('appearance.v4.pick')} onPick={() => edit({ ...draft, text: draftTokens.text, textAuto: undefined })} />
                : <ColorField label={t('appearance.v4.text')} value={draft.text} onChange={(v) => setKey('text', v)} onClear={() => edit({ ...draft, textAuto: true })} clearLabel={t('appearance.v4.auto')} />}
              {draft.sidebarText
                ? <ColorField label={t('appearance.v4.sidebarText')} value={draft.sidebarText} onChange={(v) => setKey('sidebarText', v)} onClear={() => edit({ ...draft, sidebarText: undefined })} clearLabel={t('appearance.v4.auto')} />
                : <AutoField label={t('appearance.v4.sidebarText')} hint={t('appearance.v4.sidebarTextAutoHint')} swatch={draftTokens.sidebarText} pickLabel={t('appearance.v4.pick')} onPick={() => setKey('sidebarText', draftTokens.sidebarText)} />}
              <ColorField label={t('appearance.v4.surface')} value={draft.surface} onChange={(v) => setKey('surface', v)} />
              <ColorField label={t('appearance.v4.accent')} value={draft.accent} onChange={(v) => setKey('accent', v)} />
              {draft.border
                ? <ColorField label={t('appearance.v4.border')} value={draft.border} onChange={(v) => setKey('border', v)} onClear={() => edit({ ...draft, border: undefined })} clearLabel={t('appearance.v4.borderAuto')} />
                : (
                  <div className="space-y-1.5">
                    <span className="text-sm font-semibold text-ink-hi">{t('appearance.v4.border')}</span>
                    <button type="button" onClick={() => setKey('border', draftTokens.rule)} className="block h-9 rounded-md border border-dashed border-rule-strong px-3 text-sm text-ink hover:text-ink-hi">{t('appearance.v4.borderPick')}</button>
                  </div>
                )}
            </div>

            {!readable && (
              <div role="alert" className="space-y-2 rounded-md border border-grave/50 bg-grave/10 p-3 text-sm">
                <p className="flex items-center gap-2 font-semibold text-ink-hi"><AlertTriangle className="h-4 w-4 shrink-0 text-grave" aria-hidden />{t('appearance.v4.warnTitle', { count: failing.length })}</p>
                <ul className="space-y-1.5">
                  {failing.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="text-ink">{t('appearance.v4.warnLine', { pair: pairLabel(c.id), lc: Math.round(c.lc), min: c.min })}</span>
                      <button type="button" onClick={() => fix(c)} className="rounded-md border border-rule-strong px-2.5 py-0.5 text-xs font-semibold text-ink-hi hover:bg-raised">{t('appearance.v4.fix')}</button>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-ink-low">{forced && theme === 'custom' ? t('appearance.v4.appliedAnyway') : t('appearance.v4.keptLast')}</span>
                  {!(forced && theme === 'custom') && <button type="button" onClick={applyAnyway} className="rounded-md px-2.5 py-1 text-xs font-semibold bg-brand text-brand-on hover:brightness-110">{t('appearance.v4.applyAnyway')}</button>}
                </div>
              </div>
            )}

            <div className="space-y-1.5 border-t border-rule pt-3">
              <span className="text-sm font-semibold text-ink-hi">{t('appearance.v4.shareTitle')}</span>
              <div className="flex flex-wrap items-center gap-2">
                <input value={code} onChange={(e) => { setCode(e.target.value); setCodeMsg(null) }} placeholder="ASC1-…" spellCheck={false} aria-label={t('appearance.v4.shareTitle')}
                  className="h-9 w-64 rounded-md border border-rule-strong bg-transparent px-2 font-mono text-[13px] text-ink-hi" />
                <button type="button" onClick={() => void copy()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-sm font-medium text-ink hover:text-ink-hi"><Copy className="h-3.5 w-3.5" />{t('appearance.v4.copy')}</button>
                <button type="button" onClick={importCode} disabled={!code.trim()} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-sm font-medium text-ink hover:text-ink-hi disabled:opacity-50"><Download className="h-3.5 w-3.5" />{t('appearance.v4.import')}</button>
              </div>
              <p className={cn('text-sm', codeMsg === 'bad' ? 'text-fatale' : 'text-ink-low')} aria-live="polite">
                {codeMsg === 'bad' ? t('appearance.v4.codeBad') : codeMsg === 'copied' ? t('appearance.v4.codeCopied') : codeMsg === 'imported' ? t('appearance.v4.codeImported') : t('appearance.v4.shareHint')}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Live preview and measured contrasts: sticks while the left column scrolls. Counter-audit 10/12 (left column ~230 px
          shorter at 1920): from 1536 px the aside is wider and the contrasts take 2 columns, so both columns end together. */}
      <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start" aria-label={t('appearance.preview')}>
        <h3 className="t-panel mb-2">{t('appearance.preview')}</h3>
        <LivePreview k={previewTokens} />
        <h3 className="t-panel mb-1 mt-4">{t('appearance.v4.contrasts')}</h3>
        <ul className="grid text-sm 2xl:grid-cols-2 2xl:gap-x-6">
          {(editing ? checks : checkTokens(previewTokens)).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 border-b border-rule py-1">
              <span className="min-w-0 truncate text-ink">{pairLabel(c.id)}</span>
              <span className={cn('shrink-0 font-mono text-xs tabular-nums', c.ok ? 'text-ink-low' : 'font-semibold text-grave')}>{c.ok ? '✓' : '⚠'} Lc {Math.round(c.lc)} / {c.min}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-low">{t('appearance.v4.contrastNote')}</p>
      </aside>
    </div>
  )
}

/** A gallery tile: sidebar, ground with a card, a number, a loss glyph and the button, in the palette's own colours. */
function MiniShell({ k }: { k: ThemeTokens }) {
  return (
    <div aria-hidden className="flex h-[74px] overflow-hidden rounded-md" style={{ backgroundColor: k.ground }}>
      <div className="flex w-1/4 flex-col gap-1 p-1.5" style={{ backgroundColor: k.sidebar }}>
        <span className="h-1.5 w-full rounded-sm" style={{ backgroundColor: k.sidebarActive, boxShadow: `inset 2px 0 0 ${k.accent}` }} />
        <span className="h-1.5 w-3/4 rounded-sm" style={{ backgroundColor: k.sidebarText, opacity: 0.55 }} />
        <span className="h-1.5 w-2/3 rounded-sm" style={{ backgroundColor: k.sidebarText, opacity: 0.55 }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-1.5">
        <span className="h-1.5 w-1/2 rounded-sm" style={{ backgroundColor: k.textHi }} />
        <div className="flex-1 rounded-sm p-1" style={{ backgroundColor: k.surface, border: `1px solid ${k.rule}` }}>
          <div className="flex items-center gap-1 text-[9px] font-bold leading-none"><span style={{ color: k.win }}>V</span><span style={{ color: k.fatale }}>D</span><span style={{ color: k.blue }}>12</span></div>
          <span className="mt-1 block h-1 w-3/4 rounded-sm" style={{ backgroundColor: k.text, opacity: 0.6 }} />
        </div>
        <span className="h-2.5 w-1/2 rounded-sm" style={{ backgroundColor: k.accentFill }} />
      </div>
    </div>
  )
}

/** The bigger live preview: sidebar (active item, badge), a card with figures and a V/D table with glyphs, the button and a link. */
function LivePreview({ k }: { k: ThemeTokens }) {
  const { t } = useTranslation()
  return (
    <div aria-hidden className="flex h-60 overflow-hidden rounded-lg border" style={{ borderColor: k.rule, backgroundColor: k.ground, color: k.text }}>
      <div className="flex w-[30%] flex-col gap-1 p-2 text-[11px]" style={{ backgroundColor: k.sidebar, color: k.sidebarText }}>
        <span className="rounded px-1.5 py-1">{t('nav.dashboard')}</span>
        <span className="relative rounded px-1.5 py-1 font-semibold" style={{ backgroundColor: k.sidebarActive, color: k.sidebarActiveText }}><span className="absolute inset-y-1 left-0 w-0.5 rounded-full" style={{ backgroundColor: k.accent }} />{t('nav.history')}</span>
        <span className="flex justify-between rounded px-1.5 py-1" style={{ backgroundColor: k.sidebarHover }}>{t('nav.review')}<span style={{ color: k.link }}>2</span></span>
        <span className="rounded px-1.5 py-1" style={{ color: k.sidebarTextLow }}>{t('nav.settings')}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-2 p-3 text-[11px]">
        <div className="text-sm font-semibold" style={{ color: k.textHi }}>{t('nav.statistics')}</div>
        <div className="rounded p-2" style={{ backgroundColor: k.surface, border: `1px solid ${k.rule}` }}>
          <div className="flex items-end gap-3">
            <div><div className="text-lg font-bold leading-none" style={{ color: k.textHi }}>54%</div><div style={{ color: k.textLow }}>{t('appearance.v4.sampleWr')}</div></div>
            <div><div className="text-lg font-bold leading-none" style={{ color: k.blue }}>7,4</div><div style={{ color: k.textLow }}>KDA</div></div>
          </div>
          <div className="mt-2 flex gap-1.5 font-bold">
            {['V', 'V', 'D', 'V', 'D'].map((r, i) => <span key={i} style={{ color: r === 'V' ? k.win : k.fatale }}>{r === 'V' ? '▲ V' : '▼ D'}</span>)}
          </div>
          <div className="mt-1 flex items-baseline gap-2"><span style={{ color: k.textLow }}>14:22</span><span className="font-bold" style={{ color: k.grave }}>??</span><span className="truncate">{t('appearance.sampleMoment')}</span></div>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded px-2.5 py-1 font-semibold" style={{ backgroundColor: k.accentFill, color: k.onAccent }}>{t('appearance.sampleButton')}</span>
          <span className="underline" style={{ color: k.link }}>{t('appearance.custom.link')}</span>
        </div>
      </div>
    </div>
  )
}

/** A free colour: the system picker and a hex field that takes what is typed or pasted. */
/** A colour left to « Auto » (03/12): the colour it currently takes, and « Choisir » to set one by hand. */
function AutoField({ label, hint, swatch, pickLabel, onPick }: { label: string; hint: string; swatch: string; pickLabel: string; onPick: () => void }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-semibold text-ink-hi">{label}</span>
      <div className="flex items-center gap-2">
        <span aria-hidden className="h-9 w-12 rounded-md border border-rule-strong" style={{ backgroundColor: swatch }} />
        <span className="flex h-9 items-center rounded-md border border-dashed border-rule-strong px-2.5 text-sm text-ink" title={hint}>Auto</span>
        <button type="button" onClick={onPick} className="text-xs text-ink-low underline hover:text-ink-hi">{pickLabel}</button>
      </div>
    </div>
  )
}

function ColorField({ label, value, onChange, onClear, clearLabel }: { label: string; value: string; onChange: (hex: string) => void; onClear?: () => void; clearLabel?: string }) {
  const [text, setText] = useState(value)
  const [prev, setPrev] = useState(value)
  if (value !== prev) { setPrev(value); setText(value) }
  const valid = isHex(text)
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-semibold text-ink-hi">{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-12 cursor-pointer rounded-md border border-rule-strong bg-transparent p-0.5" />
        <input
          type="text" aria-label={`${label} (hex)`} value={text} maxLength={7} spellCheck={false}
          onChange={(e) => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setText(v); if (isHex(v)) onChange(v.toUpperCase()) }}
          className={cn('h-9 w-28 rounded-md border bg-transparent px-2 font-mono text-[13px] uppercase text-ink-hi', valid ? 'border-rule-strong' : 'border-fatale')}
        />
        {onClear && <button type="button" onClick={onClear} className="text-xs text-ink-low underline hover:text-ink-hi">{clearLabel}</button>}
      </div>
    </div>
  )
}
