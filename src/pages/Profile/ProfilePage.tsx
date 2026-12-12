import { useEffect, useMemo, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildProfileSource } from '@/lib/statsExport/sources/screens'
import { useTranslation } from 'react-i18next'
import { Pencil, Lock, Check, X, Sparkles, Trophy, Mountain } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/useToast'
import { useUserStore } from '@/store/useUserStore'
import { cn } from '@/lib/utils'
import {
  BIO_MAX,
  PROFILE_BANNERS,
  PROFILE_ICONS,
  RARITY_STYLE,
  SHOWCASE_MAX,
  TIERS,
  evaluateTitles,
  isTierReached,
  loadProfile,
  saveProfile,
  tierProgress,
  type ProfilePrefs,
  type ProfileStats,
  type TitleState,
} from '@/lib/profile'
import { ProfileCard, TitlePill, TierAvatar } from '@/components/Profile/ProfileCard'
import { MasteredFundamentals } from '@/components/Profile/MasteredFundamentals'
import { BackgroundPicker } from '@/components/backgrounds/BackgroundPicker'
import { isBackgroundId } from '@/lib/backgroundCatalog'
import { useSearchParams } from 'react-router-dom'
import { useCollab } from '@/hooks/useCollab'
import { ProfileTrophyRoom } from '@/components/Rewards/TrophyRooms'
import { StaffXpHistoryLine } from '@/components/xp/StaffXp'
import { usePlayerCompetitive } from '@/components/PlayerProfile/usePlayerCompetitive'
import { ProfileStateNote } from '@/components/PlayerProfile/shared'
import { PlayerTournamentsPanel } from '@/components/PlayerProfile/PlayerTournamentsPanel'
import { PlayerScrimsPanel } from '@/components/PlayerProfile/PlayerScrimsPanel'
import { ProfilePublicSwitch } from '@/components/PlayerProfile/ProfilePublicSwitch'
import { CompetitiveSummary } from '@/components/PlayerProfile/CompetitiveSummary'

type EditTab = 'icon' | 'banner' | 'titles' | 'bio'
const PROFILE_VIEWS = ['profile', 'tournaments', 'scrims', 'trophies'] as const
type ProfileView = (typeof PROFILE_VIEWS)[number]
const EDIT_TABS: EditTab[] = ['icon', 'banner', 'titles', 'bio']
// Counter-audit 10/12 (« nothing sticks out of a card frame »): no outer drop shadow (a grey band under the panels in Latte).
const panel = 'rounded-2xl border border-hextech-border-dim/70 panel-surface p-5 backdrop-blur-sm'

export function ProfilePage() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const user = useUserStore((s) => s.user)
  const [stats, setStats] = useState<ProfileStats | null>(null)
  const [saved, setSaved] = useState<ProfilePrefs | null>(() => (user ? loadProfile(user.id) : null))
  const [draft, setDraft] = useState<ProfilePrefs | null>(null)
  const [tab, setTab] = useState<EditTab>('icon')
  // 03/12 (no page scroll at 1024 × 768): under 1280 px the card and the titles are two tabs.
  const [narrowView, setNarrowView] = useState<'card' | 'path' | 'titles'>('card')
  // Lot 26: « Mon profil · Salle des trophées perso » (maquette v2/52-trophees-3).
  const [params, setParams] = useSearchParams()
  // 07/12 (DECISIONS 07/12 « Profil joueur »): « Tournois » and « Scrims », all my teams together.
  const view: ProfileView = PROFILE_VIEWS.find((v) => v === params.get('view')) ?? 'profile'
  const setView = (v: ProfileView) => setParams((p) => { const n = new URLSearchParams(p); if (v !== 'profile') n.set('view', v); else n.delete('view'); return n }, { replace: true })
  const { myUserId } = useCollab()
  const competitive = usePlayerCompetitive(view !== 'trophies' ? myUserId : null)
  const fullHeight = view !== 'profile'

  useEffect(() => {
    window.api.getProfileStats().then(setStats).catch(() => setStats(null))
  }, [])

  const titles = useMemo(() => (stats && saved ? evaluateTitles(stats, saved.earned) : []), [stats, saved])

  // Remember newly reached titles (so a broken streak never takes one back)
  // and celebrate them once.
  useEffect(() => {
    if (!user || !saved || titles.length === 0) return
    const fresh = titles.filter((x) => x.unlocked && !saved.earned.includes(x.id))
    if (fresh.length === 0) return
    const next = { ...saved, earned: [...saved.earned, ...fresh.map((x) => x.id)] }
    saveProfile(user.id, next)
    setSaved(next)
    // A first visit unlocks everything at once — only toast genuine news.
    if (saved.earned.length > 0) {
      for (const f of fresh) toast({ title: t('profile.newTitle'), description: t(`profile.titles.${f.id}.name`) })
    }
  }, [titles, saved, user, toast, t])

  if (!user || !saved) return null
  const prefs = draft ?? saved
  const tp = tierProgress(user.xp)
  const editing = draft !== null

  const startEdit = () => { setDraft(saved); setTab('icon'); setNarrowView('titles') }
  const cancel = () => setDraft(null)
  const save = () => {
    if (!draft) return
    saveProfile(user.id, draft)
    setSaved(draft)
    setDraft(null)
    toast({ title: t('profile.saved') })
  }
  const patch = (p: Partial<ProfilePrefs>) => setDraft((d) => (d ? { ...d, ...p } : d))

  const unlockedCount = titles.filter((x) => x.unlocked).length

  return (
    // Layout audit 02/12: the header on one line; the ascension path under the card (the left column was empty under it),
    // the titles in the right column at the screen's height.
    // The trophy room (Lot 26) fills the page's height: its carousel and timeline are sized from it. Since the v2.0 audit
    // (07/12) every view does: Mon profil's columns reach the bottom and scroll inside, customising never scrolls the page.
    <div className="flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3" data-testid="profile-header">
        {/* Counter-audit 10/12 (1024: the subtitle was cut): under 1280 px the subtitle goes under the title. */}
        <div className="flex min-w-0 flex-col xl:flex-row xl:items-baseline xl:gap-3">
          <h1 className="font-display shrink-0 text-2xl font-extrabold leading-8 text-hextech-text-bright">{t('profile.title')}</h1>
          <p className="truncate text-sm text-hextech-text">{t('profile.subtitle')}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {/* The trophy room keeps its own switch (with what it opens), the other tabs get it here. */}
          {view !== 'trophies' && !editing && <ProfilePublicSwitch />}
          {fullHeight ? null : editing ? (<>
            <Button variant="outline" onClick={cancel} className="gap-1.5"><X className="h-4 w-4" />{t('common.cancel')}</Button>
            <Button onClick={save} className="gap-1.5"><Check className="h-4 w-4" />{t('profile.save')}</Button>
          </>) : (
            <Button onClick={startEdit} className="gap-1.5"><Pencil className="h-4 w-4" />{t('profile.edit')}</Button>
          )}
          {/* Export des stats (12/12): the player's own counters, the last button of the row. */}
          {!editing && <ExportMenu source={stats ? buildProfileSource(stats, user?.summonerName || user?.displayName || '', t, exportLang(i18n.language)) : null} />}
        </div>
      </div>

      <div role="tablist" aria-label={t('rewards.profileTabs')} className="flex gap-1 border-b border-rule">
        {PROFILE_VIEWS.map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setDraft(null); setView(v) }}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              view === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {t(`rewards.profileTab.${v}`)}
          </button>
        ))}
      </div>
      {view === 'trophies' ? (
        <ProfileTrophyRoom myUserId={myUserId} name={user.displayName || user.summonerName} riotId={`${user.summonerName}#${user.tagLine}`} />
      ) : view === 'tournaments' || view === 'scrims' ? (
        competitive.status !== 'ready' ? <ProfileStateNote state={competitive} />
          : view === 'tournaments' ? <PlayerTournamentsPanel profile={competitive.profile} self />
          : <PlayerScrimsPanel profile={competitive.profile} self />
      ) : (<>
      <div role="tablist" aria-label={t('profile.views.label')} className="flex gap-1 border-b border-rule xl:hidden">
        {(['card', 'path', 'titles'] as const).filter((v) => v !== 'path' || !editing).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={narrowView === v} onClick={() => setNarrowView(v)}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              narrowView === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {v === 'card' ? t('profile.views.card') : v === 'path' ? t('profile.views.path') : editing ? t('profile.views.edit') : t('profile.views.titles')}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 xl:grid-cols-12">
        <div className={cn('flex min-h-0 flex-col gap-3 overflow-y-auto xl:col-span-5', narrowView === 'titles' && 'max-xl:hidden')}>
          <div className={cn('space-y-3', narrowView === 'path' && !editing && 'max-xl:hidden')}>
          <ProfileCard
            prefs={prefs}
            stats={stats}
            titles={titles}
            displayName={user.displayName || user.summonerName}
            riotId={`${user.summonerName}#${user.tagLine}`}
            mainRole={user.mainRole}
            totalXp={user.xp}
          />
          {editing && <p className="text-center text-[11px] text-hextech-text-dim">{t('profile.livePreview')}</p>}
          </div>
          {!editing && <div className={cn(narrowView === 'card' && 'max-xl:hidden')}><TierPath currentTierId={tp.tier.id} level={tp.level} iconId={prefs.iconId} /></div>}
          {/* Audit 10/12: under 1280 px the mastered fundamentals sit in « Parcours », not behind the « Titres » tab. */}
          {!editing && narrowView === 'path' && <MasteredFundamentals className="shrink-0 xl:hidden" />}
          {!editing && <CompetitiveSummary state={competitive} onOpen={setView} className={cn('min-h-[7.5rem] flex-1 xl:[@media(max-height:999px)]:hidden', narrowView !== 'path' && 'max-xl:hidden')} />}
        </div>

        <div className={cn('flex min-h-0 flex-col gap-3 xl:col-span-7', narrowView !== 'titles' && 'max-xl:hidden')}>
          {editing ? (
            <section className={cn(panel, 'max-h-[62%] shrink-0 overflow-y-auto')} data-testid="profile-editor">
              <div role="tablist" aria-label={t('profile.editTabsLabel')} className="mb-4 flex flex-wrap gap-1 rounded-lg border border-hextech-border-dim p-1">
                {EDIT_TABS.map((id, i) => (
                  <button key={id} id={`profile-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="profile-tabpanel"
                    tabIndex={tab === id ? 0 : -1}
                    onClick={() => setTab(id)}
                    onKeyDown={(e) => {
                      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                      if (!d) return
                      e.preventDefault()
                      const next = EDIT_TABS[(i + d + EDIT_TABS.length) % EDIT_TABS.length]
                      setTab(next)
                      document.getElementById(`profile-tab-${next}`)?.focus()
                    }}
                    className={cn('flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', tab === id ? 'bg-hextech-gold text-hextech-black' : 'text-hextech-text hover:text-hextech-text-bright')}>
                    {t(`profile.editTabs.${id}`)}
                  </button>
                ))}
              </div>
              <div id="profile-tabpanel" role="tabpanel" aria-labelledby={`profile-tab-${tab}`}>

              {tab === 'icon' && (
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-5 lg:grid-cols-7">
                  {PROFILE_ICONS.map((icon, i) => {
                    const open = isTierReached(tp.tier.id, icon.unlockTier)
                    const active = prefs.iconId === icon.id
                    return (
                      <button key={icon.id} type="button" aria-disabled={!open || undefined} onClick={() => { if (open) patch({ iconId: icon.id }) }}
                        aria-pressed={active}
                        aria-label={open ? t('profile.iconLabel', { n: i + 1 }) : t('profile.iconLabelLocked', { n: i + 1, tier: t(`profile.tiers.${icon.unlockTier}`) })}
                        title={open ? undefined : t('profile.unlockAt', { tier: t(`profile.tiers.${icon.unlockTier}`) })}
                        className={cn('group relative aspect-square overflow-hidden rounded-xl border-2 transition-all', active ? 'border-hextech-gold shadow-[0_0_16px_rgba(0,0,0,0.4)]' : 'border-transparent hover:border-hextech-border', !open && 'cursor-not-allowed')}>
                        <img src={icon.url} alt="" className={cn('h-full w-full object-cover transition-transform group-hover:scale-105', !open && 'grayscale opacity-35')} />
                        {!open && (
                          <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 text-[9px] font-bold uppercase text-hextech-text-bright">
                            <Lock className="h-4 w-4" />{t(`profile.tiers.${icon.unlockTier}`)}
                          </span>
                        )}
                        {active && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-hextech-gold p-0.5 text-hextech-black" />}
                      </button>
                    )
                  })}
                </div>
              )}

              {tab === 'banner' && (
                // 06/12: the shared background catalog (palette's own first), after the theme's gradient and the profile's own banners.
                <BackgroundPicker value={prefs.bannerId} onPick={(b) => patch({ bannerId: b.id })} cols="grid-cols-2 sm:grid-cols-4 xl:grid-cols-5" dense
                  leading={PROFILE_BANNERS.filter((b) => !isBackgroundId(b.id)).map((b) => {
                    const active = prefs.bannerId === b.id
                    return (
                      <button key={b.id} type="button" role="radio" aria-checked={active} onClick={() => patch({ bannerId: b.id })}
                        className={cn('relative aspect-video overflow-hidden rounded-md border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active ? 'border-brand' : 'border-transparent hover:border-rule-strong')}>
                        {b.url ? <img src={b.url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-hextech-gold/40 via-hextech-elevated to-hextech-cyan/30" />}
                        <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-left text-[10px] font-medium text-white">{t(`profile.banners.${b.id}`)}</span>
                        {active && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-brand p-0.5 text-brand-on" />}
                      </button>
                    )
                  })} />
              )}

              {tab === 'titles' && (
                <TitlePicker titles={titles} prefs={prefs} onChange={patch} />
              )}

              {tab === 'bio' && (
                <div className="space-y-2">
                  <label className="text-xs font-medium text-hextech-text-bright">{t('profile.bioLabel')}</label>
                  <Textarea value={prefs.bio} maxLength={BIO_MAX} rows={3} placeholder={t('profile.bioPlaceholder')} onChange={(e) => patch({ bio: e.target.value })} />
                  <p className="text-right font-mono text-[10px] text-hextech-text-dim">{prefs.bio.length}/{BIO_MAX}</p>
                </div>
              )}
              </div>
            </section>
          ) : null}

          {/* 10/12/2026: the mastered fundamentals, here only (they left Mon plan); the titles list below scrolls in its frame. */}
          {!editing && <MasteredFundamentals className="shrink-0 max-xl:hidden" />}
          <section className={cn(panel, 'flex min-h-0 flex-1 flex-col')}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-hextech-text-bright">
                <Trophy className="h-4 w-4 text-hextech-gold" /> {t('profile.titlesHeading')}
              </h3>
              <span className="font-mono text-xs text-hextech-text-dim">{unlockedCount} / {titles.length}</span>
            </div>
            {titles.length === 0 ? (
              <p className="py-6 text-center text-xs text-hextech-text-dim">{t('profile.loadingStats')}</p>
            ) : (
              // Unlocked first, then the closest to unlocking; all of them, in a box filling the column (v2.0 audit: no gap).
              // Counter-audit 10/12 (last row cut with no cue): the bottom edge fades, and the list ends clear of the fade.
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be keyboard-focusable (axe scrollable-region-focusable)
              <div tabIndex={0} role="region" aria-label={t('profile.titlesRegion')} className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-2 overflow-y-auto pb-6 pr-1 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)] sm:grid-cols-2">
                {[...titles].sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || b.progress - a.progress).map((title) => (
                  <TitleRow key={title.id} title={title} />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      </>)}
    </div>
  )
}

function TitleRow({ title }: { title: TitleState }) {
  const { t } = useTranslation()
  const s = RARITY_STYLE[title.rarity]
  return (
    <div className={cn('rounded-xl border px-3 py-2 transition-colors', !title.unlocked && 'opacity-60')} style={{ borderColor: title.unlocked ? s.border : undefined, backgroundColor: title.unlocked ? s.bg : undefined }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold" style={{ color: title.unlocked ? s.text : undefined }}>
            {!title.unlocked && <Lock className="mr-1 inline h-3 w-3 text-hextech-text-dim" />}
            {t(`profile.titles.${title.id}.name`)}
          </p>
          <p className="text-[11px] text-hextech-text-dim">{t(`profile.titles.${title.id}.desc`, { count: title.threshold })}</p>
        </div>
        <span className="shrink-0 text-[9px] font-bold uppercase tracking-wider" style={{ color: s.text }}>{t(`profile.rarity.${title.rarity}`)}</span>
      </div>
      {!title.unlocked && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-hextech-elevated">
            <div className="h-full rounded-full" style={{ width: `${title.progress}%`, backgroundColor: s.text }} />
          </div>
          <span className="font-mono text-[10px] text-hextech-text-dim">{Math.min(title.value, title.threshold)}/{title.threshold}</span>
        </div>
      )}
    </div>
  )
}

function TitlePicker({ titles, prefs, onChange }: { titles: TitleState[]; prefs: ProfilePrefs; onChange: (p: Partial<ProfilePrefs>) => void }) {
  const { t } = useTranslation()
  const unlocked = titles.filter((x) => x.unlocked)
  if (unlocked.length === 0) return <p className="py-6 text-center text-xs text-hextech-text-dim">{t('profile.noTitlesYet')}</p>

  const toggleShowcase = (id: string) => {
    const has = prefs.showcase.includes(id)
    if (has) onChange({ showcase: prefs.showcase.filter((x) => x !== id) })
    else if (prefs.showcase.length < SHOWCASE_MAX) onChange({ showcase: [...prefs.showcase, id] })
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-medium text-hextech-text-bright">{t('profile.equipTitle')}</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onChange({ titleId: null })} className={cn('rounded-md border px-2 py-0.5 text-[11px]', prefs.titleId === null ? 'border-hextech-gold text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text-dim')}>
            {t('profile.noTitle')}
          </button>
          {unlocked.map((x) => (
            <button key={x.id} onClick={() => onChange({ titleId: x.id })} className={cn('rounded-md ring-offset-2 ring-offset-hextech-dark transition', prefs.titleId === x.id && 'ring-2 ring-hextech-gold')}>
              <TitlePill title={x} />
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium text-hextech-text-bright">{t('profile.showcasePick', { count: SHOWCASE_MAX })} <span className="font-mono text-hextech-text-dim">({prefs.showcase.length}/{SHOWCASE_MAX})</span></p>
        <div className="flex flex-wrap gap-2">
          {unlocked.map((x) => {
            const on = prefs.showcase.includes(x.id)
            return (
              <button key={x.id} onClick={() => toggleShowcase(x.id)} disabled={!on && prefs.showcase.length >= SHOWCASE_MAX}
                className={cn('flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition disabled:opacity-40', on ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text')}>
                {on && <Check className="h-3 w-3" />}{t(`profile.titles.${x.id}.name`)}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Iron → Master ladder: where the player is, and which icons each tier unlocks. */
function TierPath({ currentTierId, level, iconId }: { currentTierId: string; level: number; iconId: string }) {
  const { t } = useTranslation()
  const currentIdx = TIERS.findIndex((x) => x.id === currentTierId)
  return (
    <section className={panel}>
      <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-hextech-text-bright">
        <Mountain className="h-4 w-4 text-hextech-gold" /> {t('profile.path.title')}
      </h3>
      <p className="mb-5 text-[11px] text-hextech-text-dim">{t('profile.path.desc')}</p>
      <div className="relative">
        <div className="absolute left-0 right-0 top-6 h-0.5 bg-hextech-border-dim" />
        <div className="absolute left-0 top-6 h-0.5 bg-gradient-to-r from-hextech-gold/40 to-hextech-gold" style={{ width: `${(currentIdx / (TIERS.length - 1)) * 100}%` }} />
        <div className="relative grid grid-cols-8 gap-1">
          {TIERS.map((tier, i) => {
            const reached = i <= currentIdx
            const current = i === currentIdx
            const unlocks = PROFILE_ICONS.filter((ic) => ic.unlockTier === tier.id && tier.id !== 'recrue')
            return (
              <div key={tier.id} className="flex flex-col items-center text-center">
                {current ? (
                  <TierAvatar iconId={iconId} tier={tier} level={level} size={48} />
                ) : (
                  <span className={cn('mt-2 h-8 w-8 rotate-45 rounded-md border-2', !reached && 'opacity-40')}
                    style={{ borderColor: tier.to, background: reached ? `linear-gradient(135deg, ${tier.to}, ${tier.from})` : 'transparent' }} />
                )}
                <span className={cn('mt-3 text-[10px] font-bold uppercase tracking-wider', !reached && 'opacity-80')} style={{ color: tier.to }}>{t(`profile.tiers.${tier.id}`)}</span>
                <span className="text-[9px] text-hextech-text-dim">{t('profile.path.level', { level: tier.minLevel })}</span>
                {unlocks.length > 0 && (
                  <div className="mt-1.5 flex -space-x-1.5">
                    {unlocks.map((ic) => (
                      <img key={ic.id} src={ic.url} alt="" title={t('profile.path.unlocksIcon')} className={cn('h-5 w-5 rounded-full border border-hextech-dark object-cover', !reached && 'grayscale opacity-50')} />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <p className="mt-5 flex items-center gap-1.5 text-[11px] text-hextech-text-dim">
        <Sparkles className="h-3 w-3 text-hextech-gold" /> {t('profile.path.howToXp')}
      </p>
      {/* 06/12: staff XP — the latest action paid; a click opens the history (src/components/xp/StaffXp.tsx). */}
      <StaffXpHistoryLine className="mt-1.5" />
    </section>
  )
}
