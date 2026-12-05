/**
 * Player card of Espace d'équipe: a two-sided collectible card.
 *
 * Front: the team's crest (the group's logo, else its tag), the role and
 * its icon (the user's own set, src/lib/roleGlyphs.ts), the player's main
 * champion in the loading-screen art, their name in big vertical capitals,
 * topographic lines and scratches behind. It tilts toward the pointer with
 * a glare and a parallax between the layers (TiltCard).
 * Back (a click on the front turns it over): their own profile banner and
 * icon (picked on their Profile page, shared through the cloud groups), Riot
 * ID, their 5 best win rates among their most-played champions
 * (src/lib/playerCard.ts), and the edit and remove actions.
 *
 * The card's frame (DECISIONS 30/11 « Cadres et flamme »): a player holding weekly awards wears ONE award frame, the
 * v1 art (AwardFrame: MVP gold, Grinder sapphire, Addicted, or the special frame of their combination,
 * src/lib/cardAwardCore.ts), with the streak fire licking its outer edge (LobbyFlames, the Lobby's shared canvas). Without an award, the lot 9 status
 * frame (CardFrame: review streak › captain › trial › new › starter › sub, or the one they picked for their own card).
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Download, Edit2, Info, Loader2, RotateCcw, Trash2, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Role } from '@/lib/championRoles'
import { RoleGlyph } from '@/components/team/RoleGlyph'
import { CardGlare, TiltCard, parallax } from '@/components/team/TiltCard'
import { AwardFrame, frameArtInset, frameFaceMask } from '@/components/team/AwardFrame'
import { FlameAura, FlameGlow, useFlameFallback, useTeamAuraShown } from '@/components/team/LobbyFlames'
import { auraStreakOfTier } from '@/lib/awardFlame'
import { awardFrameOf } from '@/lib/cardAwardCore'
import { DefaultFrame } from '@/components/team/CardFrame'
import { BACKGROUND_ART_URLS, RENDER_BLEND } from '@/components/team/cardArt'
import type { CardFrameId } from '@/lib/cardFrameCore'
import { RenamedNote } from '@/components/team/RenamedNote'
import { CardChampionArt } from './CardChampionArt'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import { bannerUrl, iconUrl } from '@/lib/profile'
import {
  CARD_CHAMPIONS, MIN_GAMES, cardSeed, initialsOf, verticalNameSize,
  type CardChampion, type CardChampions, type Look,
} from '@/lib/playerCard'
import type { AwardHolder, TeamMember } from '@/lib/ipc'
import { AWARD_WEEK_TZ, awardRaceRows } from '@/lib/weeklyAwardsCore'
import { cn } from '@/lib/utils'
import { CARD_PATTERN_URLS, scratchesUrl, useCardLook } from '@/components/team/cardBackgrounds'
import { CARD_PATTERN_OPACITY, cardLookStyle } from '@/lib/cardLookCore'
import { wrText } from '@/lib/winrate'

/** Gold capitals outlined in the card's darkest violet (stroke under the fill). */
const OUTLINED = '[paint-order:stroke_fill] [-webkit-text-stroke:var(--stroke)_#14091d]'

export interface CardTeam {
  name: string
  tag?: string | null
  /** The cloud group's logo, when it has one. */
  logoUrl?: string | null
}

/** The team's logo, else a crest with its tag (or initials). */
function TeamCrest({ team }: { team: CardTeam }) {
  const [broken, setBroken] = useState<string | null>(null)
  if (team.logoUrl && broken !== team.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name}
        draggable={false}
        onError={() => setBroken(team.logoUrl ?? null)}
        className="h-[17cqw] max-w-[44cqw] object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]"
      />
    )
  }
  const label = (team.tag?.trim() || initialsOf(team.name)).slice(0, 4).toUpperCase()
  return (
    <svg viewBox="0 0 40 46" className="h-[15cqw] w-auto drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" role="img" aria-label={team.name}>
      <path d="M20 1 38 7v15c0 11-8 19-18 23C10 41 2 33 2 22V7Z" fill="#1b1026" stroke="#E4C285" strokeWidth="1.6" />
      <path d="M20 5 34 9.6V22c0 8.7-6.2 15.2-14 18.6C12.2 37.2 6 30.7 6 22V9.6Z" fill="none" stroke="#E4C285" strokeOpacity=".35" strokeWidth=".8" />
      <text
        x="20" y="27" textAnchor="middle" fill="#E4C285"
        fontFamily='"Big Shoulders Display", "Arial Narrow", sans-serif' fontWeight="800"
        fontSize={label.length > 3 ? 10 : 13}
      >{label}</text>
    </svg>
  )
}

function CardFront({ member, role, team, artChampion, artSkin = 0, plain, onFlip }: {
  member: TeamMember
  role: Role
  team: CardTeam
  artChampion: string | null
  artSkin?: number
  /** No award frame: the card wears the default frame of the player's choice (Lot 18). */
  plain: boolean
  /** Absent: the live preview, not clickable. */
  onFlip?: () => void
}) {
  const { t } = useTranslation()
  const name = member.displayName.trim() || member.ign || '?'
  const roleLabel = t(`team.roster.roles.${role}`, { defaultValue: role })
  const [look] = useCardLook()
  return (
    <button
      type="button"
      onClick={onFlip}
      // The picker's preview: not a control (the caption under it names the skin).
      disabled={!onFlip}
      aria-hidden={onFlip ? undefined : true}
      className="group/front absolute inset-0 disabled:cursor-default overflow-hidden rounded-lg bg-[#120b19] text-left shadow-[0_10px_30px_rgba(0,0,0,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
      style={{ ['--stroke' as string]: '0.55cqw' }}
    >
      {/* The name of the control is its sr-only label; the card art and figures are decorative for it (axe label-content-name-mismatch). */}
      <span className="sr-only">{t('team.roster.card.showDetails', { name })}</span>
      <span aria-hidden className="contents">
      <CardLookBackground memberId={member.id} />

      {/* The main champion's hosted cut-out (never the raw art); without a champion, the role's silhouette. */}
      {artChampion ? (
        <CardChampionArt championKey={artChampion} skinNum={artSkin} />
      ) : (
        <div aria-hidden className="absolute inset-x-0 bottom-[10%] flex justify-center text-white/[0.06]" style={{ transform: parallax(6) }}>
          <RoleGlyph role={role} className="h-[70cqw] w-[70cqw]" />
        </div>
      )}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[38%] bg-gradient-to-t from-[#0c0812]/85 via-[#0c0812]/35 to-transparent" />

      {/* Lot 18: the default frame, only on a card without an award frame. */}
      {plain && <DefaultFrame frame={look.defaultFrame} trim={look.trim} />}

      {/* Crest, role, role icon. */}
      <div className="absolute inset-x-0 top-[max(16px,8cqw)] flex flex-col items-center" style={{ transform: parallax(-4) }}>
        <TeamCrest team={team} />
        <span className={cn('mt-[3cqw] font-display text-[10.5cqw] uppercase leading-none tracking-[0.1em] text-[#E4C285]', OUTLINED)}>
          {roleLabel}
        </span>
        <RoleGlyph role={role} tone="gradient" className="mt-[2.5cqw] h-[11cqw] w-[11cqw] drop-shadow-[0_2px_3px_rgba(0,0,0,0.7)]" />
      </div>

      {/* #38: renamed by the Riot ID refresh; the back shows the old name and OK. */}
      {member.previousRiotId && (
        <span
          title={t('team.renamed.formerly', { name: member.previousRiotId })}
          className="absolute left-[8cqw] top-[8cqw] rounded-[3px] border border-amber-300/60 bg-black/70 px-[2cqw] py-[0.6cqw] font-mono text-[3.8cqw] font-bold uppercase leading-none tracking-wider text-amber-200"
        >
          {t('team.renamed.badge')}
        </span>
      )}

      <span aria-hidden className="absolute right-[7cqw] top-[7cqw] rounded-full bg-black/40 p-[1.6cqw] text-[#E4C285]/70 opacity-0 transition-opacity group-hover/front:opacity-100 group-focus-visible/front:opacity-100">
        <RotateCcw className="h-[5cqw] w-[5cqw]" />
      </span>
      <CardGlare />
      </span>
    </button>
  )
}

/**
 * The card's background, the same on both faces: violet glow, the chosen line pattern and scratches, filtered and
 * tinted by the card look (Espace d'équipe → Apparence des cartes). Placed per member (cardSeed), so each card's
 * pattern sits differently. `parallax` false on the back, which does not tilt with the pointer.
 */
function CardLookBackground({ memberId, parallaxOn = true }: { memberId: string; parallaxOn?: boolean }) {
  const [look] = useCardLook()
  const lookStyle = cardLookStyle(look)
  const [sx, sy] = cardSeed(memberId)
  const depth = (d: number) => (parallaxOn ? parallax(d) : undefined)
  return (
    <>
      <div aria-hidden className="absolute inset-0" style={{ filter: lookStyle.filter }}>
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(130%_80%_at_50%_0%,#432a5e_0%,#1f1430_48%,#0c0812_100%)]" />
        {look.artBackground && BACKGROUND_ART_URLS[look.artBackground] ? (
          // DECISIONS 04/12: one of the user's backgrounds (white on black: the black goes with the screen blend).
          <div
            aria-hidden
            className="absolute inset-[-6%]"
            style={{ opacity: 0.4, backgroundImage: `url("${BACKGROUND_ART_URLS[look.artBackground]}")`, backgroundSize: 'cover', backgroundPosition: 'center', mixBlendMode: RENDER_BLEND, transform: depth(-5) }}
          />
        ) : (
          <div
            aria-hidden
            className="absolute inset-[-6%]"
            style={{ opacity: CARD_PATTERN_OPACITY[look.background], backgroundImage: `url("${CARD_PATTERN_URLS[look.background]}")`, backgroundSize: '135% auto', backgroundPosition: `${(sx * 100).toFixed(0)}% ${(sy * 100).toFixed(0)}%`, transform: depth(-5) }}
          />
        )}
        <div
          aria-hidden
          className="absolute inset-[-6%] opacity-50"
          style={{ backgroundImage: `url("${scratchesUrl}")`, backgroundSize: '120% auto', backgroundPosition: `${(sy * 100).toFixed(0)}% ${(sx * 100).toFixed(0)}%`, transform: depth(-3) }}
        />
      </div>
      {lookStyle.tint && (
        <div aria-hidden className="absolute inset-0" style={{ background: lookStyle.tint.color, opacity: lookStyle.tint.opacity, mixBlendMode: 'color' }} />
      )}
    </>
  )
}

function CardBanner({ bannerId }: { bannerId: string | null }) {
  const url = bannerUrl(bannerId ?? 'theme')
  return (
    <div className="absolute inset-x-0 top-0 h-[38cqw] [mask-image:linear-gradient(to_bottom,black_35%,transparent)]" aria-hidden>
      {url ? (
        <img src={url} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-hextech-gold/35 via-hextech-elevated to-hextech-cyan/25" />
      )}
    </div>
  )
}

function CardAvatar({ look, name }: { look: Look | null; name: string }) {
  const { t } = useTranslation()
  if (look?.iconId) {
    return (
      <img
        src={iconUrl(look.iconId)}
        alt=""
        className="h-[25cqw] w-[25cqw] shrink-0 rounded-full border-2 border-hextech-black object-cover ring-2 ring-hextech-gold/70"
        draggable={false}
      />
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable so keyboard users can open the player tooltip.
          tabIndex={0}
          className="flex h-[25cqw] w-[25cqw] shrink-0 cursor-help items-center justify-center rounded-full border-2 border-hextech-black bg-hextech-elevated font-display text-[9cqw] text-hextech-text ring-1 ring-hextech-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
        >
          {initialsOf(name)}
        </div>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs px-3 py-2 leading-relaxed">
        {t('team.roster.card.noLook')}
      </TooltipContent>
    </Tooltip>
  )
}

function ChampionTile({ champion, name, picker }: {
  champion: CardChampion
  name: string
  /** On my own card (§ 14): the icon opens the skin picker of this champion; `shown` when it is the front's champion. */
  picker?: { shown: boolean; onPick: () => void }
}) {
  const { t } = useTranslation()
  const icon = useChampionIconUrl(champion.championKey)
  const losses = champion.games - champion.wins
  const iconBox = picker
    ? 'aspect-square w-full rounded-[4px] border border-hextech-border-dim object-cover transition-[transform,border-color] duration-150 motion-safe:group-hover/pick:scale-[1.15] motion-safe:group-focus-visible/pick:scale-[1.15] group-hover/pick:border-hextech-gold group-focus-visible/pick:border-hextech-gold'
    : 'aspect-square w-full rounded-[4px] border border-hextech-border-dim object-cover'
  const inner = (
    <>
      <div className="relative w-full">
        {icon ? (
          <img src={icon} alt={picker ? '' : name} className={iconBox} draggable={false} />
        ) : (
          <div className={cn(iconBox, 'bg-hextech-elevated')} />
        )}
        {picker?.shown && (
          <span aria-hidden className="absolute -left-[1cqw] -top-[1cqw] z-10 flex h-[4.6cqw] w-[4.6cqw] items-center justify-center rounded-full bg-hextech-gold text-hextech-black shadow">
            <Check className="h-[3.4cqw] w-[3.4cqw]" strokeWidth={3} />
          </span>
        )}
        <span className="absolute -bottom-[1cqw] -right-[1cqw] rounded-[3px] border border-hextech-border-dim bg-hextech-black/90 px-[0.8cqw] font-mono text-[3.6cqw] leading-tight text-hextech-text tabular-nums">
          {champion.games}
        </span>
      </div>
      <span className={cn('font-mono text-[4.6cqw] font-semibold tabular-nums', wrText(champion.winRate, champion.games, champion.lowSample))}>
        {champion.winRate}%
      </span>
    </>
  )
  return (
    <li className={cn('min-w-0', picker && 'relative hover:z-10 focus-within:z-10')}>
      <Tooltip>
        <TooltipTrigger asChild>
          {picker ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); picker.onPick() }}
              aria-label={t('team.roster.card.pick.showOnCard', { name })}
              aria-pressed={picker.shown}
              className="group/pick flex w-full cursor-pointer flex-col items-center gap-[1cqw] rounded-md focus-visible:outline-none"
            >
              {inner}
            </button>
          ) : (
            /* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable so keyboard users can open the champion tooltip. */
            <div tabIndex={0} className="flex cursor-default flex-col items-center gap-[1cqw] rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {inner}
            </div>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="px-3 py-2">
          <p className="font-semibold text-hextech-text-bright">{name}</p>
          <p className="mt-0.5 text-hextech-text">
            {t('team.roster.card.championLine', { count: champion.games, wins: champion.wins, losses, winRate: champion.winRate })}
          </p>
          {champion.lowSample && <p className="mt-0.5 text-hextech-text-dim">{t('team.roster.card.lowSample', { min: MIN_GAMES })}</p>}
        </TooltipContent>
      </Tooltip>
    </li>
  )
}

function ChampionsSection({ data, nameOf, hasRiotId, fetching, onFetch, picker }: {
  data: CardChampions
  nameOf: (key: string) => string
  hasRiotId: boolean
  fetching: boolean
  onFetch: (() => void) | null
  picker?: CardPicker
}) {
  const { t } = useTranslation()
  const empty = data.champions.length === 0
  return (
    <section className="mt-[3cqw] border-t border-hextech-border-dim/60 pt-[2.5cqw]">
      <div className="mb-[2cqw] flex justify-center">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="inline-flex cursor-help items-center gap-1 text-center font-mono text-[4.2cqw] font-semibold uppercase tracking-wider text-hextech-text-dim hover:text-hextech-text-bright focus-visible:text-hextech-text-bright focus-visible:outline-none"
            >
              {t('team.roster.card.best')}
              <Info className="h-[4.5cqw] w-[4.5cqw] shrink-0" aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs px-3 py-2 leading-relaxed">
            {t('team.roster.card.bestHelp', { n: CARD_CHAMPIONS })}
          </TooltipContent>
        </Tooltip>
      </div>

      {empty ? (
        <div className="flex min-h-[24cqw] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-hextech-border-dim px-2 py-2 text-center">
          {!hasRiotId ? (
            <span className="text-[11px] text-hextech-text-dim">{t('team.roster.card.noRiotId')}</span>
          ) : fetching ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-[11px] text-hextech-text-dim">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
              {t('team.roster.card.fetching')}
            </span>
          ) : (
            <>
              <span className="text-[11px] text-hextech-text-dim">{t('team.roster.card.noChampions')}</span>
              {onFetch && (
                <Button size="sm" variant="outline" className="h-7 max-w-full px-2 text-xs" onClick={onFetch}>
                  <Download className="mr-1.5 h-3 w-3 shrink-0" />
                  {t('team.roster.card.fetch')}
                </Button>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-5 gap-[2cqw]">
            {data.champions.map((c) => (
              <ChampionTile
                key={c.championKey}
                champion={c}
                name={nameOf(c.championKey)}
                picker={picker ? { shown: picker.shownKey === c.championKey, onPick: () => picker.onPick(c.championKey) } : undefined}
              />
            ))}
            {Array.from({ length: Math.max(0, CARD_CHAMPIONS - data.champions.length) }, (_, i) => (
              <li key={`empty-${i}`} aria-hidden className="aspect-square w-full rounded-[4px] border border-dashed border-hextech-border-dim" />
            ))}
          </ul>
          <p className="mt-[2cqw] text-center font-mono text-[4cqw] text-hextech-text-dim tabular-nums">
            {t('team.roster.card.games', { count: data.games })}
          </p>
          {picker && <p className="mt-[1cqw] text-center text-[3.8cqw] text-hextech-text-dim">{t('team.roster.card.pick.help')}</p>}
        </>
      )}
    </section>
  )
}

const AWARD_LABEL = { mvp: 'MVP', grinder: 'Grinder', addicted: 'Addicted' } as const
const AWARD_BADGE = {
  mvp: 'border-[#E4C285]/70 bg-[#2a1a08]/85 text-[#F3DCA4]',
  grinder: 'border-sky-300/60 bg-[#071a33]/85 text-sky-200',
  addicted: 'border-emerald-300/60 bg-[#062419]/85 text-emerald-200',
} as const
const AWARD_LINE: Record<string, string> = {
  mvp: 'border-[#E4C285]/40 bg-[#E4C285]/10 text-[#F3DCA4]',
  grinder: 'border-sky-400/35 bg-sky-500/10 text-sky-200',
  addicted: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
}

/**
 * The player's name, reading downward along the right edge of the front. Drawn in the `around` layer, ABOVE the award
 * frame and the flame (30/11, the user's frame art reached over it), with its ink outline and a dark halo so it reads on
 * any frame.
 */
function CardName({ name }: { name: string }) {
  return (
    <div aria-hidden data-card-name className="absolute bottom-[max(16px,8cqw)] right-[max(16px,6.5cqw)] top-[55cqw] flex flex-col justify-end" style={{ transform: parallax(-11) }}>
      <span
        className={cn('whitespace-nowrap font-display uppercase leading-[0.86] tracking-[0.02em] text-[#F3DCA4] [writing-mode:vertical-rl] [filter:drop-shadow(0_0_3px_rgba(0,0,0,0.9))_drop-shadow(0_3px_6px_rgba(0,0,0,0.75))]', OUTLINED)}
        style={{ fontSize: `${verticalNameSize(name)}cqw`, ['--stroke' as string]: '0.09em' }}
      >
        {name}
      </span>
    </div>
  )
}

/** The box a framed card's art lives in: the frame's opening (inset in cqw of the card), a size container of its own so the art scales with it. No inset: the content as is. */
function Inset({ inset, children }: { inset: { l: number; r: number; t: number; b: number } | null; children: ReactNode }) {
  if (!inset) return <>{children}</>
  return <div className="absolute [container-type:inline-size]" style={{ left: `${inset.l}cqw`, right: `${inset.r}cqw`, top: `${inset.t}cqw`, bottom: `${inset.b}cqw` }}>{children}</div>
}

/**
 * The weekly awards won, bottom left of the front. Drawn in the card's `around` layer, ABOVE the award frame and the
 * flame (30/11): the user's frame art reaches into the card (Addicted's embers, the triple's ornaments), and no art may
 * hide a badge, whatever frame comes next.
 */
/**
 * The award badges on the front: 05/12 (user: « grinder attribué à 3 personnes différentes ») only the awards the player
 * HOLDS now, « ×N » when they won it N weeks in all (before, a past week's win showed a badge too, so three players read
 * « Grinder »). The team performance score is on the back only (CardMvpScore).
 */
function AwardBadges({ holders, totals }: { holders: AwardHolder[]; totals?: { mvp: number; grinder: number } }) {
  const holds = (kind: string) => holders.some((h) => (h.kind as string) === kind)
  const badges = [
    { kind: 'mvp' as const, count: totals?.mvp ?? 0, held: holds('mvp') },
    { kind: 'grinder' as const, count: totals?.grinder ?? 0, held: holds('grinder') },
    { kind: 'addicted' as const, count: (totals as { addicted?: number } | undefined)?.addicted ?? 0, held: holds('addicted') },
  ].filter((b) => b.held)
  if (badges.length === 0) return null
  return (
    <div aria-hidden className="absolute bottom-[max(16px,16cqw)] left-[max(16px,8cqw)] flex flex-col items-start gap-[1.5cqw]" style={{ transform: parallax(-6) }}>
      {badges.map((b) => (
        <span
          key={b.kind}
          className={cn(
            'rounded-[3px] border px-[2cqw] py-[0.6cqw] font-mono text-[4.4cqw] font-bold uppercase leading-none tracking-wider shadow',
            AWARD_BADGE[b.kind],
          )}
        >
          {AWARD_LABEL[b.kind]}{b.count > 1 ? ` ×${b.count}` : ''}
        </span>
      ))}
    </div>
  )
}

/**
 * 05/12 (user: « le score doit apparaître sur le dos de carte uniquement »): the player's team performance score for the
 * MVP's week, on the back of every card, the gap to the MVP under it; framed on the MVP's own card.
 */
function CardMvpScore({ mvp }: { mvp: CardMvpStat }) {
  const { t, i18n } = useTranslation()
  const pts = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  return (
    <span data-testid="card-mvp-points" title={t('team.roster.card.award.mvpLineHint')}
      // 05/12 (user): the same words for everyone, « Score de performance d'équipe cette semaine : xx pts »; the MVP's is framed.
      className={cn('mt-[2cqw] flex flex-col gap-[0.6cqw] rounded-[3px] bg-black/70 px-[2cqw] py-[1cqw] text-[4cqw] font-semibold leading-tight text-hextech-text-bright shadow',
        mvp.holder ? cn('border-2', AWARD_BADGE.mvp) : 'border border-white/15')}>
      <span>{t('team.roster.card.award.mvpLine', { pts: pts(mvp.value) })}</span>
      {(!mvp.holder && mvp.gap > 0) || !mvp.qualified ? (
        <span className="text-hextech-text-dim">
          {[!mvp.holder && mvp.gap > 0 ? t('team.roster.card.award.mvpGap', { gap: pts(mvp.gap) }) : null, !mvp.qualified ? t('team.roster.card.award.mvpMin') : null].filter(Boolean).join(' · ')}
        </span>
      ) : null}
    </span>
  )
}

/** 05/12: a player's MVP points for the shown week: their average, their team games, the gap to the MVP. */
export interface CardMvpStat {
  value: number
  games: number
  gap: number
  holder: boolean
  qualified: boolean
}

/**
 * One line per award the player holds, on the back of the card. 05/12 (« explique 49 pts sur 3 parties, et à combien de
 * points les autres sont du MVP »): a click opens how the award is counted and the week's ranking, each player's value
 * and how far behind the holder.
 */
function AwardLines({ holders, memberName }: { holders: AwardHolder[]; memberName?: (memberId: string) => string | null }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState<AwardHolder['kind'] | null>(null)
  if (holders.length === 0) return null
  const num = (v: number, kind: AwardHolder['kind']) =>
    v.toLocaleString(i18n.language, { maximumFractionDigits: kind === 'mvp' ? 1 : 0 })
  const weekOf = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', timeZone: AWARD_WEEK_TZ })
  return (
    <ul className="mt-[2cqw] space-y-[1cqw]">
      {holders.map((h) => {
        const shown = open === h.kind
        const rows = shown ? awardRaceRows(h) : []
        const unit = t(`team.roster.card.award.unit.${h.kind}`)
        return (
          <li
            key={h.kind}
            className={cn(
              'rounded-[4px] border text-center text-[4.4cqw] leading-snug',
              AWARD_LINE[h.kind] ?? AWARD_LINE.grinder,
            )}
          >
            <button
              type="button"
              aria-expanded={shown}
              title={shown ? t('team.roster.card.award.hideRace') : t('team.roster.card.award.showRace')}
              onClick={() => setOpen(shown ? null : h.kind)}
              className="w-full rounded-[4px] px-[2.5cqw] py-[1.2cqw] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
            >
              <span className="font-semibold">{t(`team.roster.card.award.${h.kind}`)}</span>
              {h.live && <span className="text-hextech-text-dim"> · {t('team.roster.card.award.live')}</span>}
              <span className="block font-mono text-[4cqw] text-hextech-text-dim">
                {/* 05/12 (user): Addicted shows the games played alone (its plural follows them, not the ranked count). */}{t(`team.roster.card.award.${h.kind}Value`, { count: h.kind === 'addicted' ? Math.round(h.value) : h.games, value: Math.round(h.value) })}
                <Info aria-hidden className="ml-[1cqw] inline h-[3.6cqw] w-[3.6cqw] align-[-0.4cqw]" />
              </span>
            </button>
            {shown && (
              <div className="max-h-[70cqw] overflow-y-auto border-t border-white/10 px-[2.5cqw] py-[1.5cqw] text-left text-[3.8cqw] leading-snug text-hextech-text-dim">
                {/* The ranking first (« à combien de points ils sont du MVP »), then how the award is counted. */}
                {rows.length === 0 ? (
                  <p className="italic">{t('team.roster.card.award.raceEmpty')}</p>
                ) : (
                  <ol className="space-y-[0.8cqw]">
                    {rows.map((r, i) => (
                      <li key={r.memberId} className={cn(r.holder && 'text-hextech-text-bright')}>
                        <span className="flex items-baseline gap-[1.5cqw]">
                          <span className="w-[4cqw] shrink-0 text-right font-mono">{i + 1}.</span>
                          <span className="min-w-0 flex-1 truncate">{memberName?.(r.memberId) ?? t('team.roster.card.award.unknownPlayer')}</span>
                          <span className="shrink-0 font-mono">{num(r.value, h.kind)} {unit}</span>
                        </span>
                        <span className="block pl-[5.5cqw] font-mono text-[3.3cqw] text-hextech-text-dim">
                          {[
                            h.kind === 'mvp' ? t('team.roster.card.award.mvpGames', { count: r.games }) : null,
                            r.holder ? null : t('team.roster.card.award.gap', { gap: `${num(r.gap, h.kind)} ${unit}` }),
                            !r.holder && !r.qualified ? t('team.roster.card.award.notQualified') : null,
                          ].filter(Boolean).join(' · ')}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="mt-[1.5cqw] border-t border-white/10 pt-[1.2cqw] text-[3.4cqw]">{t(`team.roster.card.award.explain.${h.kind}`, { week: weekOf(h.weekStart) })}</p>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** My own card's champion picker (§ 14): the front's champion, and opening the picker for a champion of the back. */
export interface CardPicker {
  shownKey: string | null
  onPick: (championKey: string) => void
}

interface PlayerCardProps {
  member: TeamMember
  role: Role
  look: Look | null
  champions: CardChampions
  nameOf: (key: string) => string
  team: CardTeam
  /** Champion of the front art (Data Dragon key); null: the role icon. */
  artChampion: string | null
  /** Skin of the front art (Data Dragon number), 0 by default. */
  artSkin?: number
  /** My own card (§ 14): the back's champions open the skin picker. Absent on the other members' cards. */
  picker?: CardPicker
  /** Front only, not clickable (the picker's live preview). */
  preview?: boolean
  /** The weekly awards this player holds (at most one per kind). */
  holders?: AwardHolder[]
  /** 05/12: a roster member's name, for the award rankings on the back. */
  memberName?: (memberId: string) => string | null
  /** Completed weeks this player won, per award. */
  totals?: { mvp: number; grinder: number }
  /** 05/12: the player's MVP points for the shown week and their gap to the MVP (every card, the MVP's included). */
  mvp?: CardMvpStat | null
  /** Lot 9: the frames the player holds, highest first (cardFrameCore.heldFrames); the awards are added from `holders`. */
  frames?: CardFrameId[]
  /** My own card: the frame I picked among the ones I hold. */
  frameChoice?: CardFrameId | null
  /** A champion fetch is running for this team. */
  fetching: boolean
  /** Starts the champion fetch; null when the member has no Riot ID. */
  onFetch: (() => void) | null
  onEdit: () => void
  /** Removes the member; omitted when the roster follows the group's players. */
  onRemove?: () => void
  /** The edit form, shown on the back instead of the champions. */
  editForm?: ReactNode
  /** #38: the « anciennement X » note was acknowledged (previousRiotId cleared). */
  onRenameSeen?: () => void
  /** Lot 26: « Palmarès » on the back (the player's trophy room); omitted when the member has no account. */
  onPalmares?: () => void
  /** The team aura's tier (0..6, DECISIONS 05/12): the same on every card of the roster, framed or not; 0 = none. */
  auraTier?: number
}

export function PlayerCard({
  member, role, look, champions, nameOf, team, artChampion, artSkin = 0, picker, preview = false, holders = [], memberName, totals, mvp, fetching, onFetch, onEdit, onRemove, editForm, onRenameSeen, onPalmares, auraTier = 0,
}: PlayerCardProps) {
  const { t } = useTranslation()
  const [turned, setTurned] = useState(false)
  const flipped = turned || !!editForm
  const riotId = member.ign ? `${member.ign}${member.tagLine ? `#${member.tagLine}` : ''}` : null
  // One award frame for all the awards held; the status frame only on a card without one.
  const awardFrame = awardFrameOf(holders.map((h) => h.kind))
  // The team aura (DECISIONS 05/12): the team's tier, drawn as its stage's streak; hidden by the viewer's switch.
  const [auraShown] = useTeamAuraShown()
  const streak = auraShown && !preview ? auraStreakOfTier(auraTier) : 0
  const flameFallback = useFlameFallback()
  const [cardLook] = useCardLook()
  // The art fills the whole card, under the thin frame (no empty band between them); only the name and the badges keep to the frame's opening.
  const inset = awardFrame ? frameArtInset(awardFrame) : null

  return (
    <TiltCard
      className="mx-auto w-full max-w-[250px]"
      flipped={flipped}
      // A framed card ends inside its frame: the front face cut to the frame's outer silhouette (the frame IS the card's edge).
      frontStyle={awardFrame ? frameFaceMask(awardFrame) : undefined}
      // The award frame around the card, drawn with the front face, the name and the award badges on top. The streak
      // fire burns behind the card, in its tilted element (FlameAura, drawn by the Lobby's LobbyFlames); without WebGL, a static glow.
      behind={streak >= 1 ? (flameFallback ? <FlameGlow streak={streak} /> : <FlameAura streak={streak} />) : undefined}
      around={(
        <>
          {awardFrame && <AwardFrame frame={awardFrame} streak={streak} />}
          <Inset inset={inset}>
            {/* The player's liseré, just inside the award frame's opening: visible with every frame, over the art, under the name. */}
            {awardFrame && <DefaultFrame frame={cardLook.defaultFrame} trim={cardLook.trim} />}
            <CardName name={member.displayName.trim() || member.ign || '?'} />
            <AwardBadges holders={holders} totals={totals} />
          </Inset>
        </>
      )}
      front={(
        <CardFront
          member={member}
          role={role}
          team={team}
          artChampion={artChampion}
          artSkin={artSkin}
          plain={!awardFrame}
          onFlip={preview ? undefined : () => setTurned(true)}
        />
      )}
      back={(
        <div className="absolute inset-0 flex flex-col overflow-hidden rounded-lg border border-hextech-border-dim bg-[#120b19] shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
          {/* The front's background (card look), under a veil so the details read well. */}
          <CardLookBackground memberId={member.id} parallaxOn={false} />
          <div aria-hidden className="absolute inset-0 bg-hextech-black/35" />
          <CardBanner bannerId={look?.bannerId ?? null} />
          <div className="relative flex items-start justify-between p-[3cqw]">
            <button
              type="button"
              onClick={() => setTurned(false)}
              disabled={!!editForm}
              title={t('team.roster.card.back')}
              aria-label={t('team.roster.card.back')}
              className="rounded-md border border-white/10 bg-black/60 p-[2cqw] text-hextech-text-dim transition-colors hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:opacity-40"
            >
              <RotateCcw className="h-[5cqw] w-[5cqw]" />
            </button>
            <span className="inline-flex items-center gap-[1.5cqw] rounded-md border border-white/10 bg-black/60 px-[2cqw] py-[1cqw] font-mono text-[4cqw] font-semibold uppercase tracking-wider text-hextech-text-bright">
              <RoleGlyph role={role} tone="gold" className="h-[4.6cqw] w-[4.6cqw]" />
              {t(`team.roster.roles.${role}`, { defaultValue: role })}
            </span>
            {onRemove ? <button
              type="button"
              onClick={onRemove}
              title={t('team.roster.card.remove')}
              aria-label={t('team.roster.card.remove')}
              className="rounded-md border border-white/10 bg-black/60 p-[2cqw] text-hextech-text-dim transition-colors hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
            >
              <Trash2 className="h-[5cqw] w-[5cqw]" />
            </button> : <span className="w-[9cqw]" aria-hidden />}
          </div>

          <div className="relative flex min-h-0 flex-1 flex-col px-[4.5cqw] pb-[4.5cqw]">
            <div className="flex flex-col items-center text-center">
              <CardAvatar look={look} name={member.displayName} />
              <h3 className="mt-[2cqw] max-w-full truncate text-[8.5cqw] leading-none text-hextech-text-bright">{member.displayName}</h3>
              {(riotId || member.region) && (
                <p className="mt-[1cqw] max-w-full truncate font-mono text-[4.2cqw] text-hextech-text-dim">
                  {[riotId, member.region].filter(Boolean).join(' · ')}
                </p>
              )}
              <RenamedNote member={member} onCleared={onRenameSeen} className="mt-[1.5cqw]" />
            </div>

            {editForm ? (
              <div className="mt-[3cqw]">{editForm}</div>
            ) : (
              <>
                <AwardLines holders={holders} memberName={memberName} />
                {mvp && <CardMvpScore mvp={mvp} />}
                <ChampionsSection
                  data={champions}
                  nameOf={nameOf}
                  hasRiotId={!!(member.ign && member.tagLine)}
                  fetching={fetching}
                  onFetch={onFetch}
                  picker={picker}
                />
                {onPalmares && (
                  <Button size="sm" variant="outline" className="mt-auto h-8 w-full text-xs" onClick={onPalmares}>
                    <Trophy className="mr-1 h-3 w-3" />
                    {t('rewards.palmares')}
                  </Button>
                )}
                <Button size="sm" variant="outline" className={onPalmares ? 'mt-[2cqw] h-8 w-full text-xs' : 'mt-auto h-8 w-full text-xs'} onClick={onEdit}>
                  <Edit2 className="mr-1 h-3 w-3" />
                  {t('team.roster.card.edit')}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    />
  )
}

/** A free role slot, card-shaped: the role, and the add form or button. */
export function EmptySlotCard({ role, children }: { role: Role; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="mx-auto flex aspect-[1/1.75] w-full max-w-[250px] flex-col rounded-lg border border-dashed border-hextech-border-dim bg-hextech-black/30 p-3 [container-type:inline-size]">
      <div className="flex flex-1 flex-col items-center justify-center gap-[3cqw] text-center">
        <RoleGlyph role={role} className="h-[30cqw] w-[30cqw] text-hextech-text-dim/40" />
        <span className="font-display text-[9cqw] uppercase leading-none tracking-[0.1em] text-hextech-text-dim">
          {t(`team.roster.roles.${role}`, { defaultValue: role })}
        </span>
        <span className="text-xs italic text-hextech-text-dim">{t('team.roster.empty', { defaultValue: 'Empty slot' })}</span>
      </div>
      {children}
    </div>
  )
}
