import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { HelpCircle, Film, Keyboard, ChevronLeft, ChevronRight, PlayCircle, ArrowRight, Lightbulb, ListTodo, ScrollText } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RiotLegalNotice } from '@/components/legal/RiotLegalNotice'
import { cn } from '@/lib/utils'
import { useTourStore } from '@/components/Tour/tourStore'
import { CYCLE, FICHES, SECTIONS, SHOT_H, SHOT_W, type HelpFiche, type ShotName } from './helpPages'
import { AnnotatedShot, ZoneLegend } from './AnnotatedShot'

// 10/12 (DECISIONS: « Aide et tutoriel à refaire » — « les images sont trop zoomées et ce n'est pas très informatif, ça
// ne fait que montrer les pages sans vraiment les expliquer »): one fiche per sidebar page, on the page's whole capture
// with numbered markers; the cycle explained step by step on its annotated captures; tips and the player's shortcuts.

const RATIO = SHOT_W / SHOT_H
/** The explanations column keeps at least this width beside the capture (300 below xl). */
const sideMin = () => (window.matchMedia('(min-width: 1280px)').matches ? 340 : 300)
/** Room under the capture worth filling with the « below » block (else that block joins the explanations). */
const BELOW_MIN = 56
/** Room enough to also move the « belowExtra » block there (narrow windows, where the capture is short). */
const BELOW_BIG = 150
const GAP = 12

/** Each tip opens its page and shows its capture (same order as help.tips.items). */
const TIPS: Array<{ icon: LucideIcon; to: string; shot: ShotName }> = [
  { icon: Film, to: '/settings?section=enregistrement', shot: 'settings' },
  { icon: Keyboard, to: '/record', shot: 'player' },
  { icon: ListTodo, to: '/plan?tab=review', shot: 'bilan' },
  { icon: ScrollText, to: '/matchups', shot: 'matchups' },
  { icon: Keyboard, to: '/settings?section=enregistrement', shot: 'player' },
]

/** The video player's real keys (same list as the player's own sheet, PlayerBarV2 › ShortcutSheet). */
const PLAYER_SHORTCUTS: Array<[string, string]> = [
  ['Espace / K', 'playPause'], ['← →', 'seek5'], ['J L', 'seek10'], ['[ ]', 'seek1'], [', .', 'speed'], ['+ −', 'zoom'], ['M', 'sound'],
  ['F', 'fullscreen'], ['E X', 'mistake'], ['N', 'note'], ['B', 'bookmark'], ['C', 'clip'], ['I / O', 'clipBounds'], ['↵ / Échap', 'clipKeys'],
  ['H', 'bar'], ['P', 'panel'], ['Maj+P', 'side'], ['H + P', 'clean'], ['Maj+↵', 'noteNewline'],
]

type HelpTab = 'pages' | 'cycle' | 'tips'

/** The capture takes the room the explanations leave (at least sideMin), never more than the height allows. */
function useShotFit() {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const { width, height } = el.getBoundingClientRect()
      const w = Math.max(0, Math.floor(Math.min(width - sideMin() - GAP, height * RATIO)))
      const h = Math.floor(height)
      setFit((f) => (f.width === w && f.height === h ? f : { width: w, height: h }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [])
  return { ref, ...fit }
}

/** A capture with its explanations beside it. The room left under the capture (when the row is taller than the
 *  capture) holds the « below » block, so no dead band; when there is none, that block ends the explanations. */
function ShotAndSide({ shot, alt, active, onActive, side, below, belowExtra, markers = true }: {
  shot: ShotName
  alt: string
  active: number | null
  onActive: (i: number | null) => void
  side: ReactNode
  below?: ReactNode
  belowExtra?: ReactNode
  markers?: boolean
}) {
  const { ref, width, height } = useShotFit()
  const room = height - width / RATIO - GAP
  const belowFits = !!below && room >= BELOW_MIN
  const extraBelow = belowFits && !!belowExtra && room >= BELOW_BIG
  return (
    <div ref={ref} className="flex min-h-0 flex-1 gap-3">
      <div className="flex shrink-0 flex-col gap-3" style={{ width }}>
        <div data-help-zone="shot">
          <AnnotatedShot shot={shot} alt={alt} active={active} onActive={onActive} markers={markers} className="w-full" />
        </div>
        {belowFits && <div data-help-zone="below" className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-lg border border-rule bg-surface p-3">{extraBelow && belowExtra}{below}</div>}
      </div>
      <aside data-help-zone="side" className="min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto rounded-lg border border-rule bg-surface p-3">
        {side}
        {!extraBelow && belowExtra}
        {!belowFits && below}
      </aside>
    </div>
  )
}

function TryButton({ to, label }: { to: string; label?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <Button size="sm" className="shrink-0" onClick={() => navigate(to)} aria-label={label ? `${t('help.try')} : ${label}` : undefined}>
      {t('help.try')}
      <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden />
    </Button>
  )
}

function SideBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 border-t border-rule pt-3 first:border-t-0 first:pt-0">
      <h3 className="keep-caps text-xs font-semibold tracking-wide text-ink-low">{title}</h3>
      {children}
    </div>
  )
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1 text-sm text-ink">
      {items.map((s) => (
        <li key={s} className="flex gap-2"><span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-brand" /><span className="min-w-0">{s}</span></li>
      ))}
    </ul>
  )
}

/** One page of the app: picker, what it is for, its annotated capture(s) and what it can do. */
function FicheView({ fiche, onPick }: { fiche: HelpFiche; onPick: (key: string) => void }) {
  const { t } = useTranslation()
  const [view, setView] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const shot = fiche.shots[Math.min(view, fiche.shots.length - 1)]
  const index = FICHES.findIndex((f) => f.key === fiche.key)
  const base = `help.pages.${fiche.key}`
  const list = (k: string) => t(k, { returnObjects: true }) as unknown
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : [])
  const zones = arr<{ t: string; d: string }>(list(`help.shots.${shot}.zones`))
  const go = (i: number) => { setView(0); setActive(null); onPick(FICHES[(i + FICHES.length) % FICHES.length].key) }

  return (
    <section aria-labelledby="help-fiche-title" className="flex h-full min-h-[440px] flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div data-help-zone="picker" className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => go(index - 1)} aria-label={t('help.fiche.prev')}><ChevronLeft className="h-4 w-4" /></Button>
          <Select value={fiche.key} onValueChange={(k) => { setView(0); setActive(null); onPick(k) }}>
            <SelectTrigger className="h-9 w-56" aria-label={t('help.fiche.pick')}><SelectValue /></SelectTrigger>
            <SelectContent>
              {SECTIONS.map((sec) => (
                <SelectGroup key={sec}>
                  <div className="keep-caps px-2 pb-1 pt-2 text-[11px] font-semibold tracking-wide text-ink-low">{t(`nav.groups.${sec}`)}</div>
                  {FICHES.filter((f) => f.section === sec).map((f) => (
                    <SelectItem key={f.key} value={f.key}>{t(`help.pages.${f.key}.title`)}</SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => go(index + 1)} aria-label={t('help.fiche.next')}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="order-last flex min-w-0 basis-full items-center gap-3 xl:order-none xl:basis-0 xl:flex-1">
          <fiche.icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
          <div className="min-w-0">
            <h2 id="help-fiche-title" className="font-display text-lg font-bold leading-tight text-ink-hi">{t(`${base}.title`)}</h2>
            <p className="text-sm text-ink">{t(`${base}.purpose`)}</p>
          </div>
        </div>
        {fiche.shots.length > 1 && (
          <div role="radiogroup" aria-label={t('help.fiche.view')} className="flex shrink-0 rounded-md border border-rule p-0.5">
            {fiche.shots.map((s, i) => (
              <button key={s} type="button" role="radio" aria-checked={view === i} onClick={() => { setView(i); setActive(null) }}
                className={cn('h-7 rounded-[5px] px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  view === i ? 'bg-raised text-ink-hi' : 'text-ink-low hover:text-ink-hi')}>
                {t(`help.shots.${s}.label`)}
              </button>
            ))}
          </div>
        )}
        <div className="flex-1 xl:hidden" />
        <TryButton to={fiche.to} label={t(`${base}.title`)} />
      </div>

      <ShotAndSide
        shot={shot}
        alt={t('help.shotAlt', { page: t(`${base}.title`) })}
        active={active}
        onActive={setActive}
        side={<>
          <SideBlock title={t('help.fiche.zones')}><ZoneLegend items={zones} active={active} onActive={setActive} /></SideBlock>
          <SideBlock title={t('help.fiche.can')}><BulletList items={arr<string>(list(`${base}.can`))} /></SideBlock>
        </>}
        belowExtra={<SideBlock title={t('help.fiche.roles')}><BulletList items={arr<string>(list(`${base}.roles`))} /></SideBlock>}
        below={<>
          <SideBlock title={t('help.fiche.links')}>
            <div className="flex flex-wrap gap-1.5">
              {fiche.links.map((k) => {
                const f = FICHES.find((x) => x.key === k)
                if (!f) return null
                return (
                  <button key={k} type="button" onClick={() => go(FICHES.indexOf(f))}
                    className="flex items-center gap-1.5 rounded-full border border-rule px-2.5 py-1 text-xs font-semibold text-ink hover:border-rule-strong hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    <f.icon className="h-3.5 w-3.5 text-ink-low" aria-hidden />
                    {t(`help.pages.${k}.title`)}
                  </button>
                )
              })}
            </div>
          </SideBlock>
        </>}
      />
    </section>
  )
}

export function HelpPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const startTour = useTourStore((s) => s.start)
  // 03/12 (the page never scrolls): tabs; a long tab scrolls in its panel.
  const [tab, setTab] = useState<HelpTab>('pages')
  const [ficheKey, setFicheKey] = useState('dashboard')
  const fiche = FICHES.find((f) => f.key === ficheKey) ?? FICHES[0]
  const [cycleIndex, setCycleIndex] = useState(0)
  const [cycleActive, setCycleActive] = useState<number | null>(null)
  const [tipIndex, setTipIndex] = useState(0)
  const cycle = CYCLE[cycleIndex]

  const tabs: Array<{ id: HelpTab; label: string }> = [
    { id: 'pages', label: t('help.tabs.pages') },
    { id: 'cycle', label: t('help.tabs.cycle') },
    { id: 'tips', label: t('help.tabs.tips') },
  ]
  const tipItems = t('help.tips.items', { returnObjects: true }) as string[]
  const cycleZones = t(`help.shots.${cycle.shot}.zones`, { returnObjects: true }) as Array<{ t: string; d: string }>
  const keyLabel = (keys: string) => keys === 'Espace / K'
    ? `${t('recordPlayer.shortcuts.space')} / K`
    : keys.replace('Échap', t('recording.clip.escKey')).replace('Maj', t('recordPlayer.shortcuts.shift'))

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <div className="flex min-h-10 items-center gap-3">
        <h1 className="font-display flex shrink-0 items-center gap-3 text-2xl font-bold text-hextech-gold-bright">
          <HelpCircle className="h-6 w-6" />
          {t('help.title')}
        </h1>
        <p className="min-w-0 flex-1 truncate text-sm text-hextech-text">{t('help.subtitle')}</p>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => startTour(true)}>
          <PlayCircle className="mr-1.5 h-4 w-4" aria-hidden />
          {t('help.replayTour')}
        </Button>
      </div>

      <div role="tablist" aria-label={t('help.toc')} data-help-zone="tabs" className="flex shrink-0 flex-wrap gap-1 border-b border-rule">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`help-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="help-tabpanel"
            onClick={() => setTab(item.id)}
            className={cn('-mb-px flex h-9 items-center border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              tab === item.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* relative: absolute descendants stay inside this scroll, not the page's. */}
      <div id="help-tabpanel" role="tabpanel" aria-labelledby={`help-tab-${tab}`} className="relative min-h-0 flex-1 overflow-y-auto">
        {tab === 'pages' && <FicheView key={fiche.key} fiche={fiche} onPick={setFicheKey} />}

        {/* The cycle: five steps in a row; the chosen one explained (what you do, why) on its annotated capture. */}
        {tab === 'cycle' && (
          <div className="flex h-full min-h-[440px] flex-col gap-3">
            <ol className="grid shrink-0 grid-cols-5 gap-2">
              {CYCLE.map((s, i) => {
                const on = i === cycleIndex
                return (
                  <li key={s.key} className="relative">
                    {i > 0 && <span aria-hidden className={cn('absolute -left-2 top-1/2 h-px w-2', i <= cycleIndex ? 'bg-brand' : 'bg-rule-strong')} />}
                    <button type="button" onClick={() => { setCycleIndex(i); setCycleActive(null) }} aria-expanded={on} aria-controls="help-cycle-detail"
                      className={cn('flex h-11 w-full min-w-0 items-center gap-2.5 rounded-md border px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                        on ? 'border-brand/60 bg-raised' : 'border-rule hover:border-rule-strong hover:bg-raised/60')}>
                      <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums',
                        i <= cycleIndex ? 'border-brand text-brand' : 'border-rule-strong text-ink-low')}>{i + 1}</span>
                      <span className="min-w-0 truncate text-sm font-semibold text-ink-hi">{t(`help.cycle.${s.key}.title`)}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
            <section id="help-cycle-detail" aria-labelledby="help-cycle-title" className="flex min-h-0 flex-1 flex-col gap-3">
              <ShotAndSide
                shot={cycle.shot}
                alt={t('help.shotAlt', { page: t(`help.cycle.${cycle.key}.title`) })}
                active={cycleActive}
                onActive={setCycleActive}
                side={<>
                  <div className="flex items-center gap-2">
                    <cycle.icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
                    <h2 id="help-cycle-title" className="min-w-0 flex-1 font-display text-lg font-bold text-ink-hi">{cycleIndex + 1}. {t(`help.cycle.${cycle.key}.title`)}</h2>
                  </div>
                  <SideBlock title={t('help.cycle.what')}><p className="text-sm text-ink">{t(`help.cycle.${cycle.key}.what`)}</p></SideBlock>
                  <SideBlock title={t('help.cycle.why')}><p className="text-sm text-ink">{t(`help.cycle.${cycle.key}.why`)}</p></SideBlock>
                  <SideBlock title={t('help.fiche.zones')}><ZoneLegend items={Array.isArray(cycleZones) ? cycleZones : []} active={cycleActive} onActive={setCycleActive} /></SideBlock>
                </>}
                belowExtra={<SideBlock title={t('help.fiche.can')}><BulletList items={(t(`help.pages.${cycle.fiche}.can`, { returnObjects: true }) as string[]) ?? []} /></SideBlock>}
                below={<>
                  <div className="flex flex-wrap items-center gap-2">
                    <TryButton to={cycle.to} label={t(`help.cycle.${cycle.key}.title`)} />
                    <Button variant="ghost" size="sm" onClick={() => { setCycleIndex((cycleIndex + 1) % CYCLE.length); setCycleActive(null) }}>
                      {t('help.cycle.next')}
                      <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                </>}
              />
            </section>
          </div>
        )}

        {/* Tips (each opens its page, its capture beside) | the video player's real shortcuts; Riot's notice at the foot. */}
        {tab === 'tips' && (
          <div className="flex h-full min-h-[440px] flex-col">
            <ShotAndSide
              shot={TIPS[tipIndex]?.shot ?? 'player'}
              markers={false}
              alt={t('help.shotAlt', { page: tipItems[tipIndex] ?? '' })}
              active={null}
              onActive={() => {}}
              side={<>
                <section aria-labelledby="help-tips-title" className="space-y-2">
                  <h2 id="help-tips-title" className="flex items-center gap-2 text-base font-semibold text-ink-hi">
                    <Lightbulb className="h-5 w-5 text-brand" aria-hidden />
                    {t('help.tips.tipsTitle')}
                  </h2>
                  <ul className="flex flex-col gap-1.5">
                    {tipItems.map((tip, index) => {
                      const meta = TIPS[index]
                      const Icon = meta?.icon ?? Lightbulb
                      const on = index === tipIndex
                      return (
                        <li key={index} className={cn('flex items-center gap-1 rounded-md border pr-3 transition-colors', on ? 'border-brand/60 bg-raised' : 'border-rule hover:border-rule-strong')}>
                          <button type="button" onClick={() => setTipIndex(index)} aria-pressed={on}
                            className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-raised" aria-hidden><Icon className={cn('h-[18px] w-[18px]', on ? 'text-brand' : 'text-ink-low')} /></span>
                            <span className="min-w-0 flex-1 text-sm text-ink">{tip}</span>
                          </button>
                          {meta && (
                            <button type="button" onClick={() => navigate(meta.to)}
                              className="flex shrink-0 items-center gap-0.5 rounded text-sm font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                              {t('help.try')}
                              <ChevronRight className="h-4 w-4" aria-hidden />
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
                <section aria-labelledby="help-keys-title" className="space-y-2 border-t border-rule pt-3">
                  <div>
                    <h2 id="help-keys-title" className="flex items-center gap-2 text-base font-semibold text-ink-hi">
                      <Keyboard className="h-5 w-5 text-brand" aria-hidden />
                      {t('help.shortcuts.title')}
                    </h2>
                    <p className="text-xs text-ink-low">{t('help.shortcuts.hint')}</p>
                  </div>
                  <dl className="grid gap-x-4 gap-y-1.5 2xl:grid-cols-2">
                    {PLAYER_SHORTCUTS.map(([keys, k]) => (
                      <div key={k} className="flex items-center gap-3 text-sm">
                        {/* Audit 10/12: a key cap that holds in Latte too (surface cap, strong frame, deeper bottom edge). */}
                        <dt className="min-w-[84px] rounded-[4px] border border-b-2 border-rule-strong bg-surface px-1.5 py-0.5 text-center text-xs font-semibold text-ink-hi shadow-sm">{keyLabel(keys)}</dt>
                        <dd className="text-ink">{t(`recordPlayer.shortcuts.${k}`)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </>}
              below={
                /* R7: Riot's legal notice stays in its official English wording; a translation follows for French readers. */
                <div>
                  <RiotLegalNotice withTitle />
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-low">{t('help.riotNote')}</p>
                </div>
              }
            />
          </div>
        )}
      </div>
    </div>
  )
}
