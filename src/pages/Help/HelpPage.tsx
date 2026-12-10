import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  HelpCircle,
  LayoutDashboard,
  Swords,
  Film,
  FileSearch,
  ClipboardList,
  TrendingUp,
  Settings,
  Lightbulb,
  Keyboard,
  ChevronRight,
  CalendarDays,
  Shield,
  Briefcase,
  Users,
  PlayCircle,
  ArrowRight,
  Share2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RiotLegalNotice } from '@/components/legal/RiotLegalNotice'
import { cn } from '@/lib/utils'
import { useCollab } from '@/hooks/useCollab'
import { useTourStore } from '@/components/Tour/tourStore'
import { tourRoleOf, type TourRole } from '@/components/Tour/tourSteps'

// Audit 10/12: the captures come in both palette families (Obsidian for the dark palettes, Latte for the light ones),
// at 1.25× so they stay sharp at 1920 (.harness/_help1012.mjs).
const SHOT_FILES = import.meta.glob<string>('../../assets/help/*/*.webp', { eager: true, import: 'default' })
type ShotName = 'dashboard' | 'session' | 'record' | 'review' | 'stats' | 'history' | 'planning' | 'lobby' | 'management' | 'team-stats' | 'settings' | 'player' | 'assessment'
const shotUrl = (name: ShotName, light: boolean) => SHOT_FILES[`../../assets/help/${light ? 'latte' : 'obsidian'}/${name}.webp`]

/** Light palette in use? (applyTheme sets the root's color-scheme); follows a palette change made while the page is open. */
function useLightPalette(): boolean {
  const read = () => document.documentElement.style.colorScheme === 'light'
  const [light, setLight] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setLight(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] })
    return () => obs.disconnect()
  }, [])
  return light
}

// 10/12 (user: « update page aide et la rendre plus visuelle (trop de texte uniquement, il faut un peu d'images /
// interactions) »): real captures of the app (made-up demo account, .harness/_help1012.mjs), one page at a time, short
// texts, an « Essayer » button to the page, and the guided tour replayable from here.

interface Feature { key: string; icon: LucideIcon; to: string; shot: ShotName; roles: TourRole[] }

const FEATURES: Feature[] = [
  { key: 'dashboard', icon: LayoutDashboard, to: '/', shot: 'dashboard', roles: ['player', 'staff'] },
  { key: 'session', icon: Swords, to: '/session', shot: 'session', roles: ['player'] },
  { key: 'record', icon: Film, to: '/record', shot: 'record', roles: ['player', 'staff'] },
  { key: 'review', icon: FileSearch, to: '/review', shot: 'review', roles: ['player', 'staff'] },
  { key: 'stats', icon: TrendingUp, to: '/stats', shot: 'stats', roles: ['player'] },
  { key: 'teamStats', icon: Users, to: '/team', shot: 'team-stats', roles: ['staff'] },
  { key: 'planning', icon: CalendarDays, to: '/planning', shot: 'planning', roles: ['player', 'staff'] },
  { key: 'lobby', icon: Shield, to: '/team-space', shot: 'lobby', roles: ['player', 'staff'] },
  { key: 'management', icon: Briefcase, to: '/management', shot: 'management', roles: ['staff'] },
  { key: 'settings', icon: Settings, to: '/settings', shot: 'settings', roles: ['player', 'staff'] },
]

/** The cycle's five steps, with the page each one happens on and its capture. */
const CYCLE: Array<{ key: string; icon: LucideIcon; to: string; shot: ShotName }> = [
  { key: 'assessment', icon: ClipboardList, to: '/assessment', shot: 'assessment' },
  { key: 'session', icon: Swords, to: '/session', shot: 'session' },
  { key: 'record', icon: Film, to: '/record', shot: 'record' },
  { key: 'review', icon: FileSearch, to: '/review', shot: 'review' },
  { key: 'stats', icon: TrendingUp, to: '/stats', shot: 'stats' },
]

/** Each tip has its icon, the capture of its page and opens that page (same order as help.tips.items). */
const TIPS: Array<{ icon: LucideIcon; to: string; shot: ShotName }> = [
  { icon: Film, to: '/settings', shot: 'record' }, { icon: Keyboard, to: '/record', shot: 'review' },
  { icon: TrendingUp, to: '/stats?tab=progress', shot: 'stats' }, { icon: ClipboardList, to: '/history', shot: 'history' },
  { icon: Share2, to: '/settings', shot: 'settings' },
]

/** The video player's real keys (same list as the player's own sheet, PlayerBarV2 › ShortcutSheet). */
const PLAYER_SHORTCUTS: Array<[string, string]> = [
  ['Espace / K', 'playPause'], ['← →', 'seek5'], ['J L', 'seek10'], ['[ ]', 'seek1'], [', .', 'speed'], ['+ −', 'zoom'], ['M', 'sound'],
  ['F', 'fullscreen'], ['E X', 'mistake'], ['N', 'note'], ['B', 'bookmark'], ['C', 'clip'], ['I / O', 'clipBounds'], ['↵ / Échap', 'clipKeys'],
  ['H', 'bar'], ['P', 'panel'], ['Maj+P', 'side'], ['H + P', 'clean'], ['Maj+↵', 'noteNewline'],
]

type HelpTab = 'discover' | 'cycle' | 'tips'

/** A capture of the app in its frame (nothing sticks out). The page always shows its full width and only its bottom is
 *  cropped (audit 10/12: « coupées au bord droit »): the captures are 1208 × 1000 and the frame (in a width container) is
 *  never taller than 82.7 % of its width (a narrow column, Découvrir at 1024, included). */
function Shot({ name, alt, className }: { name: ShotName; alt: string; className?: string }) {
  const light = useLightPalette()
  return (
    <div className={cn('relative min-h-0 flex-1 [container-type:inline-size]', className)}>
      <div className="relative h-full max-h-[82.7cqw] w-full overflow-hidden rounded-md border border-rule bg-ground">
        <img src={shotUrl(name, light)} alt={alt} draggable={false} className="absolute inset-0 h-full w-full object-cover object-top" />
      </div>
    </div>
  )
}

function TryButton({ to, label }: { to: string; label?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <Button size="sm" onClick={() => navigate(to)} aria-label={label ? `${t('help.try')} : ${label}` : undefined}>
      {t('help.try')}
      <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden />
    </Button>
  )
}

export function HelpPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const startTour = useTourStore((s) => s.start)
  const { groups } = useCollab()
  // 03/12 (the page never scrolls): tabs; a long tab scrolls in its panel.
  const [tab, setTab] = useState<HelpTab>('discover')
  const [role, setRole] = useState<TourRole>(() => tourRoleOf(groups))
  const features = FEATURES.filter((f) => f.roles.includes(role))
  const [featureKey, setFeatureKey] = useState<string>('dashboard')
  const feature = features.find((f) => f.key === featureKey) ?? features[0]
  const [cycleIndex, setCycleIndex] = useState(0)
  const [tipIndex, setTipIndex] = useState(0)
  const cycle = CYCLE[cycleIndex]

  const tabs: Array<{ id: HelpTab; label: string }> = [
    { id: 'discover', label: t('help.tabs.discover') },
    { id: 'cycle', label: t('help.tabs.cycle') },
    { id: 'tips', label: t('help.tabs.tips') },
  ]
  const tipItems = t('help.tips.items', { returnObjects: true }) as string[]
  const points = (base: string) => t(`${base}.points`, { returnObjects: true }) as string[]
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

      <div role="tablist" aria-label={t('help.toc')} className="flex shrink-0 flex-wrap gap-1 border-b border-rule">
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
        {/* Discover: the pages one by one (list | capture of the chosen page), for a player or for the staff. */}
        {tab === 'discover' && feature && (
          <div className="grid h-full min-h-[480px] grid-cols-[220px_minmax(0,1fr)] gap-3 xl:grid-cols-[260px_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col gap-2">
              <div role="radiogroup" aria-label={t('help.discover.forWho')} className="grid shrink-0 grid-cols-2 rounded-md border border-rule p-0.5">
                {(['player', 'staff'] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}
                    className={cn('h-8 rounded-[5px] text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                      role === r ? 'bg-raised text-ink-hi' : 'text-ink-low hover:text-ink-hi')}>
                    {t(`help.discover.${r}`)}
                  </button>
                ))}
              </div>
              <ul className="flex min-h-0 flex-1 flex-col gap-1.5">
                {features.map((f) => {
                  const on = f.key === feature.key
                  return (
                    <li key={f.key} className="flex min-h-0 flex-1">
                      <button type="button" onClick={() => setFeatureKey(f.key)} aria-pressed={on}
                        className={cn('flex w-full min-w-0 items-center gap-3 rounded-md border px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                          on ? 'border-brand/60 bg-raised' : 'border-rule hover:border-rule-strong hover:bg-raised/60')}>
                        <f.icon className={cn('h-[18px] w-[18px] shrink-0', on ? 'text-brand' : 'text-ink-low')} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink-hi">{t(`help.pages.${f.key}.title`)}</span>
                          <span className="block truncate text-xs text-ink-low">{t(`help.pages.${f.key}.tag`)}</span>
                        </span>
                        {on && <ChevronRight className="h-4 w-4 shrink-0 text-brand" aria-hidden />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>

            <section aria-labelledby="help-feature-title" className="flex min-h-0 flex-col gap-3 rounded-lg border border-rule bg-surface p-3">
              <Shot name={feature.shot} alt={t('help.shotAlt', { page: t(`help.pages.${feature.key}.title`) })} />
              <div className="flex shrink-0 flex-wrap items-end gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <h2 id="help-feature-title" className="font-display text-lg font-bold text-ink-hi">{t(`help.pages.${feature.key}.title`)}</h2>
                  <p className="text-sm text-ink">{t(`help.pages.${feature.key}.body`)}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {points(`help.pages.${feature.key}`).map((p) => (
                      <li key={p} className="rounded-full border border-rule px-2.5 py-0.5 text-xs text-ink">{p}</li>
                    ))}
                  </ul>
                </div>
                <TryButton to={feature.to} label={t(`help.pages.${feature.key}.title`)} />
              </div>
            </section>
          </div>
        )}

        {/* The cycle: five steps in a row (straight rule between them), the chosen one opened below with its capture. */}
        {tab === 'cycle' && (
          <div className="flex h-full min-h-[480px] flex-col gap-3">
            <ol className="grid shrink-0 grid-cols-5 gap-2">
              {CYCLE.map((s, i) => {
                const on = i === cycleIndex
                return (
                  <li key={s.key} className="relative">
                    {i > 0 && <span aria-hidden className={cn('absolute -left-2 top-1/2 h-px w-2', i <= cycleIndex ? 'bg-brand' : 'bg-rule-strong')} />}
                    <button type="button" onClick={() => setCycleIndex(i)} aria-expanded={on} aria-controls="help-cycle-detail"
                      className={cn('flex h-14 w-full min-w-0 flex-col items-start justify-center gap-1 rounded-md border px-3 text-left transition-colors xl:flex-row xl:items-center xl:justify-start xl:gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                        on ? 'border-brand/60 bg-raised' : 'border-rule hover:border-rule-strong hover:bg-raised/60')}>
                      <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums xl:h-7 xl:w-7 xl:text-sm',
                        i <= cycleIndex ? 'border-brand text-brand' : 'border-rule-strong text-ink-low')}>{i + 1}</span>
                      <span className="w-full min-w-0 truncate text-sm font-semibold text-ink-hi xl:w-auto">{t(`help.cycle.${s.key}.title`)}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
            {/* Audit 10/12 (I-10.13): the capture takes the height; the how-to steps sit in one row at their own height. */}
            <section id="help-cycle-detail" aria-labelledby="help-cycle-title" className="flex min-h-0 flex-1 flex-col gap-3 rounded-lg border border-rule bg-surface p-3">
              <Shot name={cycle.shot} alt={t('help.shotAlt', { page: t(`help.cycle.${cycle.key}.title`) })} className="min-h-[200px]" />
              <div className="grid shrink-0 items-center gap-3 xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_auto]">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <cycle.icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
                    <h2 id="help-cycle-title" className="font-display text-lg font-bold text-ink-hi">{t(`help.cycle.${cycle.key}.title`)}</h2>
                  </div>
                  <p className="text-sm text-ink">{t(`help.cycle.${cycle.key}.body`)}</p>
                </div>
                <ol className="grid gap-2 sm:grid-cols-3">
                  {points(`help.cycle.${cycle.key}`).map((p, i) => (
                    <li key={p} className="flex min-w-0 items-center gap-2.5 rounded-md border border-rule px-3 py-2 text-sm text-ink">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-raised text-xs font-bold tabular-nums text-ink-hi">{i + 1}</span>
                      <span className="min-w-0">{p}</span>
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap items-center gap-2 xl:flex-col xl:items-stretch">
                  <TryButton to={cycle.to} label={t(`help.cycle.${cycle.key}.title`)} />
                  {cycleIndex < CYCLE.length - 1 && (
                    <Button variant="ghost" size="sm" onClick={() => setCycleIndex(cycleIndex + 1)}>
                      {t('help.cycle.next')}
                      <ChevronRight className="ml-1 h-4 w-4" aria-hidden />
                    </Button>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Tips (each opens its page) | the video player's real shortcuts; Riot's notice at the foot. */}
        {tab === 'tips' && (
          <div className="flex min-h-full flex-col gap-3">
            {/* Audit 10/12 (I-10.13): rows keep their own height; from xl the chosen tip's page and the video player
                take the rest of each column, so nothing is stretched at 1920. */}
            <div className="grid flex-1 gap-3 xl:grid-cols-2">
              <section aria-labelledby="help-tips-title" className="flex min-h-0 flex-col gap-2 rounded-lg border border-rule bg-surface p-4">
                <h2 id="help-tips-title" className="flex items-center gap-2 text-base font-semibold text-ink-hi">
                  <Lightbulb className="h-5 w-5 text-brand" aria-hidden />
                  {t('help.tips.tipsTitle')}
                </h2>
                <ul className="flex shrink-0 flex-col gap-1.5">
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
                {TIPS[tipIndex] && <Shot name={TIPS[tipIndex].shot} alt={t('help.shotAlt', { page: tipItems[tipIndex] ?? '' })} className="hidden min-h-[180px] xl:block" />}
              </section>

              <section aria-labelledby="help-keys-title" className="flex min-h-0 flex-col gap-2 rounded-lg border border-rule bg-surface p-4">
                <div>
                  <h2 id="help-keys-title" className="flex items-center gap-2 text-base font-semibold text-ink-hi">
                    <Keyboard className="h-5 w-5 text-brand" aria-hidden />
                    {t('help.shortcuts.title')}
                  </h2>
                  <p className="text-xs text-ink-low">{t('help.shortcuts.hint')}</p>
                </div>
                <dl className="grid shrink-0 gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {PLAYER_SHORTCUTS.map(([keys, k]) => (
                    <div key={k} className="flex items-center gap-3 text-sm">
                      {/* Audit 10/12: a key cap that holds in Latte too (surface cap, strong frame, deeper bottom edge). */}
                      <dt className="min-w-[84px] rounded-[4px] border border-b-2 border-rule-strong bg-surface px-1.5 py-0.5 text-center text-xs font-semibold text-ink-hi shadow-sm">{keyLabel(keys)}</dt>
                      <dd className="text-ink">{t(`recordPlayer.shortcuts.${k}`)}</dd>
                    </div>
                  ))}
                </dl>
                <Shot name="player" alt={t('help.shotAlt', { page: t('help.shortcuts.title') })} className="hidden min-h-[180px] xl:block" />
              </section>
            </div>

            {/* R7: Riot's legal notice stays in its official English wording; a translation follows for French readers. */}
            <div className="shrink-0 rounded-lg border border-rule p-3">
              <RiotLegalNotice withTitle />
              <p className="mt-1 text-[11px] leading-relaxed text-ink-low">{t('help.riotNote')}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
