/**
 * The looking-for-team announcement itself, drawn at the exported size:
 * one player (solo) as a 16:9 poster or a 2:1 card, or several players
 * searching together (multi search) as a lobby of five seats, the
 * searched ones marked "+".
 *
 * Lot 22 (03/12): every part the editor can change carries `data-lft-zone`;
 * in the editor (`editor`), an empty part gets an invisible box of its own
 * (`data-lft-ghost`, removed from the export) so it can be clicked too.
 * Ghosts are absolutely placed: the picture is the same with or without them.
 */
import type { CSSProperties, ReactNode } from 'react'
import { championArtUrl, displayTextEm, fitFontSize, LFT_FORMATS, lobbySeats, monoTextFits, type LftRole } from '@/lib/lftCore'
import { lftRankLine, minRankLabel, type LftRankLine } from '@/lib/lftEditorCore'
import type { QueueRank } from '@/lib/rankCore'
import type { LftBackdrop, LftCardFrame, LftDesign, LftPlayerView, LftPosterProps, LftSeatInfo } from './types'
import { CARD_PATTERN_OPACITY, cardLookStyle, DEFAULT_FRAMES } from '@/lib/cardLookCore'
import { CARD_PATTERN_URLS, DEFAULT_FRAME_URLS, scratchesUrl } from '@/components/team/cardBackgrounds'
import { awardFrameSlices } from '@/components/team/AwardFrame'
import type { AwardFrameId } from '@/lib/cardAwardCore'
import swirl1 from '@/assets/ascend-bg-swirl-1.jpg'
import swirl2 from '@/assets/ascend-bg-swirl-2.jpg'
import hero from '@/assets/ascend-hero.jpg'
import { backgroundById } from '@/lib/backgroundCatalog'
import { alpha, type LftAccent } from './theme'
import {
  abs, Avatar, ChampionSquare, Cover, DiscordLine, Frame, FONT_DISPLAY, FONT_MONO, InfoPair, INK, Kicker,
  MessageBox, PosterRoot, RankEmblem, rankTitle, RoleIcon, RuleKicker, Shade, TagPills, TEXT_DIM, tierName, TraitLine, TraitList, Watermark,
} from './parts'

/** Ascend's own backgrounds (« Fond Ascend »). */
export const ASCEND_BACKDROPS: Record<'swirl-1' | 'swirl-2' | 'hero', string> = { 'swirl-1': swirl1, 'swirl-2': swirl2, hero }
/** « Fond Ascend »: one of Ascend's own pictures, or a background of the shared catalog (06/12); `thumb` for the pickers. */
export function backdropSrc(id: string, thumb = false): string {
  const own = (ASCEND_BACKDROPS as Record<string, string>)[id]
  if (own) return own
  const b = backgroundById(id)
  return (thumb ? b?.thumb : b?.full) ?? ASCEND_BACKDROPS['swirl-1']
}

export function LftPoster(raw: LftPosterProps) {
  const props = raw.design.show.region ? raw : { ...raw, region: null }
  if (props.mode === 'multi') return props.format === 'banner' ? <LobbyBanner {...props} /> : <LobbyCard {...props} />
  const player = props.players[0]
  const { width, height } = LFT_FORMATS[props.format]
  if (!player) return <PosterRoot width={width} height={height}><Backdrop accent={props.accent} /></PosterRoot>
  return props.format === 'banner' ? <SoloBanner {...props} player={player} /> : <SoloCard {...props} player={player} />
}

type SoloProps = LftPosterProps & { player: LftPlayerView }

const roleName = (t: LftPosterProps['t'], role: LftRole) => t(`team.roster.roles.${role}`)

/** A rank title in capitals ("GRAND MAÎTRE · 1247 LP") kept inside its width: the display face's estimate is for
 *  mixed case, capitals run about 15 % wider. */
const rankSize = (title: string, width: number, max: number) => fitFontSize(title, width * 0.85, max, Math.round(max * 0.6))

/** The editor's handle on a part of the picture. */
const zone = (id: string) => ({ 'data-lft-zone': id })

/** An empty part's clickable box in the editor; never exported, never drawn. */
function Ghost({ id, on, style }: { id: string; on?: boolean; style: CSSProperties }) {
  if (!on) return null
  return <div data-lft-ghost="" data-lft-zone={id} style={abs({ ...style, pointerEvents: 'none' })} />
}

/** A ghost inside a column, without taking room in it. */
function GhostSlot({ id, on, style }: { id: string; on?: boolean; style: CSSProperties }) {
  if (!on) return null
  return (
    <div data-lft-ghost="" style={{ position: 'relative', height: 0, width: '100%' }}>
      <Ghost id={id} on style={style} />
    </div>
  )
}

// ── Rank ───────────────────────────────────────────────────────────────────

interface RankBits {
  rank: QueueRank | null
  title: string
  peak: boolean
  line: LftRankLine | null
}

/** What a card says of the rank (its setting: current or peak, stats), null when it says nothing. */
function rankBits(player: LftPlayerView, t: LftPosterProps['t']): RankBits | null {
  if (player.rankSetting.mode === 'hidden') return null
  if (!player.rank) {
    const title = rankTitle(null, player.rankState, t)
    return title ? { rank: null, title, peak: false, line: null } : null
  }
  const line = lftRankLine(player.rank, player.rankSetting, tierName(t))
  return { rank: player.rank, title: line.title, peak: player.peak, line }
}

/** "Solo/Duo · 12 LP · 52 % WR · 186 parties", each part when asked. */
function statsText(bits: RankBits, t: LftPosterProps['t'], opts: { queue?: boolean; lp?: boolean; rest?: boolean } = {}): string {
  const s = bits.line?.stats
  const parts: string[] = []
  if (opts.queue && bits.rank && bits.line?.stats) parts.push(t(bits.rank.queue === 'solo' ? 'team.lft.poster.queueSolo' : 'team.lft.poster.queueFlex'))
  if (s && opts.lp !== false && s.lp !== null) parts.push(`${s.lp} LP`)
  if (s && opts.rest !== false && s.winRate !== null) parts.push(t('team.lft.poster.wr', { winRate: s.winRate }))
  if (s && opts.rest !== false && s.games !== null) parts.push(t('team.lft.poster.games', { count: s.games }))
  return parts.join('  ·  ')
}

/** The small « PEAK » before a peak rank. */
function PeakBadge({ size, accent, t }: { size: number; accent: LftAccent; t: LftPosterProps['t'] }) {
  return (
    <span style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: size * 0.35, padding: `${size * 0.12}px ${size * 0.3}px`, borderRadius: size * 0.12, background: accent.main, color: INK, fontFamily: FONT_MONO, fontWeight: 800, fontSize: size * 0.5, lineHeight: 1.1, letterSpacing: '0.12em' }}>
      {t('team.lft.poster.peak')}
    </span>
  )
}

// ── Backgrounds ────────────────────────────────────────────────────────────

/** The splash of a skin framed on the champion's face: Data Dragon's
 *  « centered » splash (Riot's own framing of each skin, 16:9), the face near
 *  the middle; the plain splash if it can't be loaded. */
function splashArt(key: string, version: string, skin: number) {
  return { src: championArtUrl('centered', key, version, skin), fallback: championArtUrl('splash', key, version, skin) }
}

/** Where the face sits in a centered splash: the same point of the picture
 *  lands on the same point of the poster in 16:9 and in 2:1 (cover). */
const FACE_POSITION = '50% 30%'

/** The colour's glow and the card pattern, as behind the Lobby cards. */
function PatternLayer({ accent, design, width, scratches }: { accent: LftAccent; design: LftDesign; width: number; scratches?: boolean }) {
  const id = design.look.background
  return (
    <>
      <Shade style={{ background: `radial-gradient(130% 85% at 50% 0%, ${alpha(accent.main, 0.32)} 0%, ${accent.deep} 48%, ${INK} 100%)` }} />
      <Shade style={{ opacity: Math.min(0.5, CARD_PATTERN_OPACITY[id] * 1.7), backgroundImage: `url("${CARD_PATTERN_URLS[id]}")`, backgroundSize: `${Math.max(400, Math.round(width * 0.42))}px auto`, backgroundRepeat: 'repeat' }} />
      {scratches && <Shade style={{ opacity: 0.4, backgroundImage: `url("${scratchesUrl}")`, backgroundSize: `${Math.max(400, Math.round(width * 0.36))}px auto`, backgroundRepeat: 'repeat' }} />}
    </>
  )
}

/** A champion's cut-out standing at the bottom, centred (92 % of the height). */
function CutoutFigure({ src }: { src: string }) {
  return <img src={src} alt="" draggable={false} style={abs({ left: 0, right: 0, bottom: 0, margin: '0 auto', height: '92%', width: '100%', maxWidth: 'none', objectFit: 'contain', objectPosition: 'center bottom' })} />
}

/** « Fond de l'annonce » when it isn't the cards' own: Ascend's picture, the PC's picture framed, or a plain colour. */
function BackdropPicture({ backdrop }: { backdrop: LftBackdrop }) {
  if (backdrop.kind === 'color') return <Shade style={{ background: backdrop.color }} />
  if (backdrop.kind === 'ascend') return <Cover src={backdropSrc(backdrop.ascend)} />
  const img = backdrop.image
  if (!img) return <Shade style={{ background: INK }} />
  const at = `${img.x}% ${img.y}%`
  return <Cover src={img.src} position={at} style={{ transform: `scale(${img.zoom})`, transformOrigin: at }} />
}

/**
 * What sits behind the announcement (« Fond de l'annonce »): as the cards
 * (the splash art, else a card pattern over the colour's glow), Ascend's
 * picture, the PC's picture or a plain colour. The design's colour filter,
 * blur and light touch this background layer only (DECISIONS 03/12): the
 * champion's cut-out is a second layer above it, and the text, ranks, cards
 * and icons come after. The colour filter blends inside the layer
 * (isolation), never with what's above.
 */
function ArtLayer({ design, accent, art, position, coverStyle, width, cutout }: {
  design: LftDesign
  accent: LftAccent
  art: { src: string; fallback?: string } | null
  position?: string
  coverStyle?: CSSProperties
  /** Width drawn, to scale the blur from card pixels. */
  width: number
  /** 21/11 (spec § 22): the champion's cut-out, drawn over the card background like the Lobby card. */
  cutout?: string | null
}) {
  const look = cardLookStyle(design.look, width / 320)
  const own = design.backdrop.kind !== 'cards'
  return (
    <>
      <div data-lft-background="" style={abs({ inset: 0, overflow: 'hidden', isolation: 'isolate' })}>
        <div style={abs({ inset: design.look.blur > 0 ? '-3%' : 0, filter: look.filter })}>
          {own ? (
            <BackdropPicture backdrop={design.backdrop} />
          ) : cutout ? (
            <PatternLayer accent={accent} design={design} width={width} />
          ) : design.art === 'splash' && art ? (
            <Cover src={art.src} fallback={art.fallback} position={position} style={coverStyle} />
          ) : design.art === 'pattern' ? (
            <PatternLayer accent={accent} design={design} width={width} scratches />
          ) : (
            <Backdrop accent={accent} />
          )}
        </div>
        {look.tint && <Shade style={{ background: look.tint.color, opacity: look.tint.opacity, mixBlendMode: 'color' }} />}
      </div>
      {cutout && <CutoutFigure src={cutout} />}
    </>
  )
}

/** Without a champion to show: the announcement's colour on dark. */
function Backdrop({ accent }: { accent: LftAccent }) {
  return (
    <Shade
      style={{
        background: `radial-gradient(ellipse 60% 70% at 30% 20%, ${alpha(accent.main, 0.22)}, transparent 65%), radial-gradient(ellipse 50% 60% at 85% 90%, ${alpha(accent.main, 0.12)}, transparent 70%), linear-gradient(135deg, #1C140C, ${INK})`,
      }}
    />
  )
}

/** The player's name in the display face, gradient on dark. */
function NameText({ text, size, accent, maxWidth, style }: { text: string; size: number; accent: LftAccent; maxWidth: number; style?: CSSProperties }) {
  return (
    <div
      style={{
        maxWidth,
        fontFamily: FONT_DISPLAY,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1,
        padding: `${size * 0.04}px ${size * 0.05}px`,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        color: 'transparent',
        backgroundImage: `linear-gradient(180deg, #FFFBF2 25%, ${accent.soft} 100%)`,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        filter: 'drop-shadow(0 4px 16px rgba(0, 0, 0, 0.85))',
        ...style,
      }}
    >
      {text}
    </div>
  )
}

// ── Solo: 16:9 poster ──────────────────────────────────────────────────────

function SoloBanner({ player, region, content, accent, version, t, design, editor }: SoloProps) {
  const { width, height } = LFT_FORMATS.banner
  const main = player.champions[0]
  const bits = rankBits(player, t)
  const rank = bits?.rank ?? null
  const stats = bits ? statsText(bits, t, { queue: true }) : ''
  const champs = player.champions.slice(0, design.championCount)
  return (
    <PosterRoot width={width} height={height}>
      <ArtLayer design={design} accent={accent} art={player.artKey || main ? splashArt(player.artKey ?? main!.key, version, player.skin) : null} position={FACE_POSITION} width={width} cutout={player.artCutoutUrl} />
      <Shade style={{ background: 'linear-gradient(90deg, rgba(11,8,5,0.94) 0%, rgba(11,8,5,0.5) 26%, rgba(11,8,5,0.4) 50%, rgba(11,8,5,0.62) 74%, rgba(11,8,5,0.95) 100%)' }} />
      <Shade style={{ background: 'linear-gradient(180deg, rgba(11,8,5,0.85) 0%, rgba(11,8,5,0) 25%, rgba(11,8,5,0) 55%, rgba(11,8,5,0.96) 100%)' }} />
      <Shade style={{ background: `radial-gradient(ellipse 30% 42% at 50% 48%, ${alpha(accent.main, 0.16)}, transparent 72%)` }} />
      {design.show.frame && <Frame accent={accent} inset={30} />}

      <div style={abs({ left: 80, top: 74 })}>
        <InfoPair zone="lookingFor" label={t('team.lft.poster.lookingFor')} value={content.lookingFor} accent={accent} labelSize={19} valueSize={46} maxWidth={560} />
      </div>
      <Ghost id="lookingFor" on={editor && !content.lookingFor} style={{ left: 80, top: 74, width: 380, height: 90 }} />
      <div style={abs({ right: 80, top: 74 })}>
        <InfoPair zone="languages" label={t('team.lft.poster.languages')} value={content.languages} accent={accent} labelSize={19} valueSize={46} maxWidth={560} align="right" />
      </div>
      <Ghost id="languages" on={editor && !content.languages} style={{ right: 80, top: 74, width: 380, height: 90 }} />
      <div style={abs({ left: 0, right: 0, top: 58, display: 'flex', flexDirection: 'column', alignItems: 'center' })}>
        <Kicker zone="kicker" accent={accent} size={19}>{design.kicker || t('team.lft.poster.kicker')}</Kicker>
        {region && (
          <div {...zone('region')} style={{ marginTop: 8, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 100, lineHeight: 1, letterSpacing: '0.08em', color: '#F7EEDC' }}>{region}</div>
        )}
      </div>
      <Ghost id="region" on={editor && !region} style={{ left: 860, top: 92, width: 200, height: 96 }} />

      <div style={abs({ left: 430, right: 430, top: 262, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' })}>
        <div {...zone('role')} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <RoleIcon role={player.role} size={76} color={accent.main} />
          <div style={{ marginTop: 12, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 50, lineHeight: 1, letterSpacing: '0.2em', textTransform: 'uppercase', color: accent.bright, paddingLeft: '0.2em' }}>
            {roleName(t, player.role)}
          </div>
        </div>
        <div {...zone('player')} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: 1060 }}>
          <NameText text={player.name} size={fitFontSize(player.name, 1000, 172, 80)} accent={accent} maxWidth={1060} />
          {player.riotLine && monoTextFits(player.riotLine, 28 * 1.1, 1060) && <div style={{ marginTop: 4, fontFamily: FONT_MONO, fontSize: 28, color: '#D9CCB0', letterSpacing: '0.06em', textShadow: '0 2px 12px rgba(0,0,0,0.95)' }}>{player.riotLine}</div>}
        </div>
        {bits ? (
          <div {...zone('rank')} style={{ marginTop: 22, display: 'flex', alignItems: 'center', gap: 22 }}>
            {rank && <RankEmblem tier={rank.tier} width={210} />}
            <div style={{ textAlign: rank ? 'left' : 'center' }}>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: rankSize(bits.title, (rank ? 820 : 1060) - (bits.peak ? 110 : 0), 64), lineHeight: 1, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#F7EEDC', whiteSpace: 'nowrap' }}>
                {bits.peak && <PeakBadge size={36} accent={accent} t={t} />}
                {bits.title}
              </div>
              {stats && <div style={{ marginTop: 10, fontFamily: FONT_MONO, fontSize: 23, color: accent.soft, whiteSpace: 'nowrap' }}>{stats}</div>}
            </div>
          </div>
        ) : (
          <GhostSlot id="rank" on={editor} style={{ left: '20%', width: '60%', top: 22, height: 120 }} />
        )}
      </div>

      {(player.strengths.length > 0 || player.weaknesses.length > 0) ? (
        <div {...zone('traits')} style={abs({ left: 80, top: 300, width: 330, display: 'flex', flexDirection: 'column', gap: 34 })}>
          <TraitList label={t('team.lft.poster.strengths')} items={player.strengths} accent={accent} size={32} />
          <TraitList label={t('team.lft.poster.weaknesses')} items={player.weaknesses} accent={accent} size={26} weak />
        </div>
      ) : (
        <Ghost id="traits" on={editor} style={{ left: 80, top: 300, width: 330, height: 180 }} />
      )}

      {design.show.mains && champs.length > 0 ? (
        <div {...zone('mains')} style={abs({ right: 80, top: 262, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 18 })}>
          <Kicker accent={accent} size={17} style={{ marginBottom: 4 }}>{t('team.lft.poster.mains')}</Kicker>
          {champs.map((c) => (
            <div key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 30, lineHeight: 1, letterSpacing: '0.03em', textTransform: 'uppercase', color: '#F3EADA', whiteSpace: 'nowrap' }}>{c.name}</div>
                {design.show.champStats && c.games > 0 && (
                  <div style={{ marginTop: 5, fontFamily: FONT_MONO, fontSize: 15, color: TEXT_DIM, whiteSpace: 'nowrap' }}>
                    {t('team.lft.poster.champGames', { count: c.games, winRate: c.winRate ?? 0 })}
                  </div>
                )}
              </div>
              <ChampionSquare src={championArtUrl('icon', c.key, version)} size={100} accent={accent} />
            </div>
          ))}
        </div>
      ) : (
        <Ghost id="mains" on={editor} style={{ right: 80, top: 262, width: 300, height: 480 }} />
      )}

      <div style={abs({ left: 0, right: 0, bottom: 74, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 })}>
        <TagPills zone="tags" tags={content.tags} accent={accent} size={21} style={{ justifyContent: 'center' }} />
        <MessageBox zone="message" text={content.message} accent={accent} size={23} lines={2} style={{ maxWidth: 940 }} />
      </div>
      <Ghost id="tags" on={editor && content.tags.length === 0} style={{ left: 760, bottom: content.message ? 190 : 74, width: 400, height: 44 }} />
      <Ghost id="message" on={editor && !content.message} style={{ left: 490, bottom: 74, width: 940, height: 70 }} />
      <div style={abs({ left: 80, bottom: 76 })}>
        <DiscordLine zone="discord" handle={content.discord} accent={accent} size={30} t={t} />
      </div>
      <Ghost id="discord" on={editor && !content.discord} style={{ left: 80, bottom: 76, width: 340, height: 42 }} />
      <Watermark size={46} style={abs({ right: 80, bottom: 70 })} />
    </PosterRoot>
  )
}

// ── Solo: 2:1 card ─────────────────────────────────────────────────────────

const ROLE_ORDER: LftRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

function SoloCard({ player, region, content, accent, version, t, design, editor }: SoloProps) {
  const { width, height } = LFT_FORMATS.card
  const main = player.champions[0]
  const bits = rankBits(player, t)
  const rank = bits?.rank ?? null
  const avatar = player.avatarUrl ?? (main ? championArtUrl('icon', main.key, version) : null)
  const nameSize = fitFontSize(player.name, 420, 64, 34)
  const riotRoom = 560 - Math.min(440, displayTextEm(player.name) * nameSize) - 12 - (region ? region.length * 15 * 0.72 + 26 : 0)
  const line1 = bits ? statsText(bits, t, { queue: true, rest: false }) : ''
  const line2 = bits ? statsText(bits, t, { lp: false }) : ''
  const info = [
    content.lookingFor && { id: 'lookingFor', label: t('team.lft.poster.lookingFor'), value: content.lookingFor },
    content.languages && { id: 'languages', label: t('team.lft.poster.languages'), value: content.languages },
  ].filter(Boolean) as Array<{ id: string; label: string; value: string }>
  const champs = player.champions.slice(0, design.championCount)
  return (
    <PosterRoot width={width} height={height}>
      <ArtLayer design={design} accent={accent} art={player.artKey || main ? splashArt(player.artKey ?? main!.key, version, player.skin) : null} position={FACE_POSITION} coverStyle={{ opacity: 0.4 }} width={width} cutout={player.artCutoutUrl} />
      <Shade style={{ background: `linear-gradient(100deg, rgba(11,8,5,0.96) 0%, rgba(11,8,5,0.78) 45%, rgba(11,8,5,0.7) 70%, rgba(11,8,5,0.9) 100%)` }} />
      <Shade style={{ background: `radial-gradient(ellipse 40% 55% at 12% 15%, ${alpha(accent.main, 0.2)}, transparent 70%), radial-gradient(ellipse 30% 45% at 88% 18%, ${alpha(accent.main, 0.14)}, transparent 70%)` }} />
      {design.show.frame && <Frame accent={accent} inset={16} gap={6} diamond={9} />}
      <Ghost id="kicker" on={editor} style={{ left: 470, top: 12, width: 260, height: 24 }} />

      <div style={abs({ left: 50, top: 42, display: 'flex', gap: 26, alignItems: 'center' })}>
        <div {...zone('player')}>
          <Avatar src={avatar} name={player.name} size={112} accent={accent} />
        </div>
        <div style={{ width: 560 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, whiteSpace: 'nowrap' }}>
            <div {...zone('player')} style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <NameText text={player.name} size={nameSize} accent={accent} maxWidth={440} style={{ filter: 'none', padding: 0 }} />
              {player.riotLine && monoTextFits(player.riotLine, 22, riotRoom) && <span style={{ fontFamily: FONT_MONO, fontSize: 22, color: TEXT_DIM }}>{player.riotLine}</span>}
            </div>
            {region && <span {...zone('region')} style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 700, color: accent.main, letterSpacing: '0.12em', border: `1px solid ${alpha(accent.main, 0.5)}`, borderRadius: 4, padding: '3px 7px', alignSelf: 'center' }}>{region}</span>}
          </div>
          <div style={{ marginTop: 10, height: 1, width: 540, background: `linear-gradient(90deg, ${alpha(accent.main, 0.75)}, transparent)` }} />
          <div style={{ marginTop: 12 }}>
            <DiscordLine zone="discord" handle={content.discord} accent={accent} size={21} t={t} />
            <GhostSlot id="discord" on={editor && !content.discord} style={{ left: 0, top: 0, width: 300, height: 28 }} />
          </div>
        </div>
      </div>
      <Ghost id="region" on={editor && !region} style={{ left: 740, top: 52, width: 80, height: 30 }} />

      {bits ? (
        <div {...zone('rank')} style={abs({ right: 46, top: 30, width: 250, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' })}>
          {rank ? <RankEmblem tier={rank.tier} width={196} /> : <div style={{ height: 40 }} />}
          <div style={{ marginTop: rank ? -6 : 0, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: rankSize(bits.title, bits.peak ? 190 : 250, 32), lineHeight: 1, textTransform: 'uppercase', color: '#F7EEDC', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
            {bits.peak && <PeakBadge size={22} accent={accent} t={t} />}
            {bits.title}
          </div>
          {(line1 || line2) && (
            <div style={{ marginTop: 6, fontFamily: FONT_MONO, fontSize: 13, lineHeight: 1.5, color: accent.soft, whiteSpace: 'nowrap' }}>
              {line1 && <div>{line1}</div>}
              {line2 && <div style={{ color: TEXT_DIM }}>{line2}</div>}
            </div>
          )}
        </div>
      ) : (
        <Ghost id="rank" on={editor} style={{ right: 46, top: 30, width: 250, height: 200 }} />
      )}

      {info.length > 0 && (
        <div style={abs({ left: 50, top: 176, display: 'flex', gap: 34, whiteSpace: 'nowrap' })}>
          {info.map((i) => (
            <div key={i.id} {...zone(i.id)} style={{ display: 'flex', alignItems: 'baseline', gap: 10, maxWidth: 420, overflow: 'hidden' }}>
              <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, letterSpacing: '0.22em', textTransform: 'uppercase', color: TEXT_DIM }}>{i.label}</span>
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 22, color: accent.soft, overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.value}</span>
            </div>
          ))}
        </div>
      )}
      <Ghost id="lookingFor" on={editor && !content.lookingFor} style={{ left: 50, top: 172, width: 260, height: 30 }} />
      <Ghost id="languages" on={editor && !content.languages} style={{ left: content.lookingFor ? 520 : 330, top: 172, width: 220, height: 30 }} />

      {(player.strengths.length > 0 || player.weaknesses.length > 0) ? (
        <div {...zone('traits')} style={abs({ left: 50, top: 207, maxWidth: 830, display: 'flex', gap: 30, overflow: 'hidden' })}>
          <TraitLine label={t('team.lft.poster.strengths')} items={player.strengths} accent={accent} size={17} maxWidth={500} />
          <TraitLine label={t('team.lft.poster.weaknesses')} items={player.weaknesses} accent={accent} size={17} weak maxWidth={330} />
        </div>
      ) : (
        <Ghost id="traits" on={editor} style={{ left: 50, top: 205, width: 560, height: 26 }} />
      )}

      <div {...zone('role')} style={abs({ left: 50, top: 244 })}>
        <RuleKicker accent={accent} size={13} width={330}>{t('team.lft.poster.role')}</RuleKicker>
        <div style={{ marginTop: 30, display: 'flex', gap: 10 }}>
          {ROLE_ORDER.map((r) => {
            const on = r === player.role
            return (
              <div key={r} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7 }}>
                {on && (
                  <span style={abs({ top: -12, left: '50%', transform: 'translateX(-50%)', zIndex: 1, fontFamily: FONT_MONO, fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', background: accent.main, color: INK, borderRadius: 3, padding: '2px 6px' })}>
                    {t('team.lft.poster.main')}
                  </span>
                )}
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: `${on ? 2 : 1}px solid ${on ? accent.main : 'rgba(255,255,255,0.12)'}`,
                    background: on ? alpha(accent.main, 0.16) : 'rgba(255,255,255,0.03)',
                    boxShadow: on ? `0 0 22px ${alpha(accent.main, 0.4)}` : 'none',
                    opacity: on ? 1 : 0.45,
                  }}
                >
                  <RoleIcon role={r} size={32} color={on ? accent.bright : '#CFC4AE'} />
                </div>
                <span style={{ fontFamily: FONT_MONO, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: on ? accent.bright : TEXT_DIM, opacity: on ? 1 : 0.6 }}>
                  {t(`team.lft.poster.roleShort.${r}`)}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {design.show.mains && champs.length > 0 ? (
        <div {...zone('mains')} style={abs({ left: 432, top: 244 })}>
          <RuleKicker accent={accent} size={13} width={718}>{t('team.lft.poster.mains')}</RuleKicker>
          <div style={{ marginTop: 18, display: 'flex', gap: 22 }}>
            {champs.map((c) => (
              <div key={c.key} style={{ width: 118, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <div style={{ position: 'relative' }}>
                  <ChampionSquare src={championArtUrl('icon', c.key, version)} size={96} accent={accent} />
                  <div style={abs({ right: -8, bottom: -8, width: 30, height: 30, borderRadius: '50%', background: INK, border: `1px solid ${alpha(accent.main, 0.8)}`, display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
                    <RoleIcon role={player.role} size={18} color={accent.main} />
                  </div>
                </div>
                <span style={{ maxWidth: 118, fontSize: 15, fontWeight: 600, color: '#F3EADA', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Ghost id="mains" on={editor} style={{ left: 432, top: 244, width: 718, height: 160 }} />
      )}

      <div style={abs({ left: 50, right: 50, top: 420 })}>
        <TagPills zone="tags" tags={content.tags} accent={accent} size={15} />
        <MessageBox zone="message" text={content.message} accent={accent} size={17} lines={2} style={{ marginTop: content.tags.length ? 14 : 0 }} />
      </div>
      <Ghost id="tags" on={editor && content.tags.length === 0} style={{ left: 50, top: content.message ? 392 : 420, width: 360, height: 26 }} />
      <Ghost id="message" on={editor && !content.message} style={{ left: 50, top: content.tags.length ? 462 : 452, width: 1000, height: 52 }} />
      <Watermark size={26} style={abs({ right: 40, bottom: 30 })} />
    </PosterRoot>
  )
}

// ── Multi search: lobby ────────────────────────────────────────────────────

interface SeatSizes {
  w: number
  h: number
  name: [max: number, min: number]
  tag: number
  emblem: number
  rank: number
  details: number
  champ: number
  badge: number
  plus: number
  roleIcon: number
  roleText: number
  label: number
}

/**
 * A lobby seat's portrait: a player card, never touched by the announcement
 * background's colour filter, blur or light (DECISIONS 03/12).
 *  - The player's cut-out (when they picked one): over the card pattern, at
 *    full height and centred so the face sits in the top third, above the name.
 *  - Else « Art du champion »: the skin's loading-screen art (Riot's portrait
 *    framing of the champion); « Motif »: the card pattern, the loading art
 *    faint behind it so the card still shows who plays.
 */
function SeatArt({ player, accent, design, version, width }: { player: LftPlayerView; accent: LftAccent; design: LftDesign; version: string; width: number }) {
  const key = player.artKey ?? player.champions[0]?.key
  if (player.artCutoutUrl) {
    return (
      <>
        <PatternLayer accent={accent} design={design} width={width} />
        <img src={player.artCutoutUrl} alt="" draggable={false} style={abs({ left: 0, right: 0, top: '3%', bottom: 0, width: '100%', height: '97%', maxWidth: 'none', objectFit: 'cover', objectPosition: '50% 0%' })} />
      </>
    )
  }
  if (player.cardArt === 'pattern') {
    return (
      <>
        {key && <Cover src={championArtUrl('loading', key, version, player.skin)} position="center 18%" style={{ opacity: 0.35 }} />}
        <PatternLayer accent={accent} design={design} width={width} />
      </>
    )
  }
  if (key) return <Cover src={championArtUrl('loading', key, version, player.skin)} position="center 18%" />
  return <Backdrop accent={accent} />
}

/** A card's liseré: one of the 3 default liserés inside the card, or an award frame around it (its crown rises above). */
function SeatFrame({ frame, w, h }: { frame: LftCardFrame; w: number; h: number }) {
  if ((DEFAULT_FRAMES as readonly string[]).includes(frame)) {
    return <img src={DEFAULT_FRAME_URLS[frame as (typeof DEFAULT_FRAMES)[number]]} alt="" draggable={false} style={abs({ inset: 0, width: '100%', height: '100%', maxWidth: 'none', pointerEvents: 'none' })} />
  }
  const f = awardFrameSlices(frame as AwardFrameId)
  const over = f.over * w
  return (
    <div
      style={abs({
        left: 0,
        top: -over,
        width: w,
        height: h + over,
        boxSizing: 'border-box',
        borderStyle: 'solid',
        borderColor: 'transparent',
        borderWidth: `${f.widths.t * w}px ${f.widths.r * w}px ${f.widths.b * w}px ${f.widths.l * w}px`,
        borderImageSource: `url("${f.url}")`,
        borderImageSlice: f.slice,
        borderImageRepeat: 'stretch',
        filter: 'drop-shadow(0 4px 10px rgba(0,0,0,0.55))',
        pointerEvents: 'none',
      })}
    />
  )
}

function SeatPlayer({ player, accent, version, t, s, design }: { player: LftPlayerView; accent: LftAccent; version: string; t: LftPosterProps['t']; s: SeatSizes; design: LftDesign }) {
  const bits = rankBits(player, t)
  const rank = bits?.rank ?? null
  const stats = bits ? statsText(bits, t) : ''
  const award = !!player.frame && !(DEFAULT_FRAMES as readonly string[]).includes(player.frame)
  return (
    <div {...zone(`card:${player.id}`)} style={{ position: 'relative', width: s.w, height: s.h }}>
      <div style={{ position: 'relative', width: s.w, height: s.h, borderRadius: 10, overflow: 'hidden', border: award ? 'none' : `2px solid ${alpha(accent.main, 0.75)}`, background: accent.deep, boxShadow: `0 18px 40px rgba(0,0,0,0.55), 0 0 0 1px ${INK}` }}>
        <SeatArt player={player} accent={accent} design={design} version={version} width={s.w * 2} />
        <Shade style={{ background: 'linear-gradient(180deg, rgba(11,8,5,0.35) 0%, rgba(11,8,5,0) 22%, rgba(11,8,5,0.25) 42%, rgba(11,8,5,0.88) 62%, rgba(11,8,5,0.98) 100%)' }} />
        {player.frame && !award && <SeatFrame frame={player.frame} w={s.w} h={s.h} />}
        <div style={abs({ left: 0, right: 0, top: 0, height: Math.max(3, s.w * 0.014), background: `linear-gradient(90deg, transparent, ${accent.main}, transparent)` })} />
        <div style={abs({ left: s.w * 0.06, top: s.w * 0.06, width: s.badge, height: s.badge, borderRadius: '50%', background: 'rgba(11,8,5,0.78)', border: `1px solid ${alpha(accent.main, 0.85)}`, display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
          <RoleIcon role={player.role} size={s.badge * 0.6} color={accent.bright} />
        </div>
        <div style={abs({ left: 0, right: 0, bottom: s.h * 0.035, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: `0 ${s.w * 0.05}px` })}>
          <NameText text={player.name} size={fitFontSize(player.name, s.w * 0.86, s.name[0], s.name[1])} accent={accent} maxWidth={s.w * 0.92} />
          {player.riotLine && monoTextFits(player.riotLine, s.tag, s.w * 0.9) && <div style={{ fontFamily: FONT_MONO, fontSize: s.tag, color: TEXT_DIM, marginTop: 2, whiteSpace: 'nowrap' }}>{player.riotLine}</div>}
          {rank ? <RankEmblem tier={rank.tier} width={s.emblem} /> : <div style={{ height: s.emblem * 0.25 }} />}
          {bits && (
            <div style={{ marginTop: rank ? -s.emblem * 0.06 : 0, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: rankSize(bits.title, s.w * (bits.peak ? 0.68 : 0.9), s.rank), lineHeight: 1, textTransform: 'uppercase', color: '#F7EEDC', whiteSpace: 'nowrap' }}>
              {bits.peak && <PeakBadge size={s.rank * 0.72} accent={accent} t={t} />}
              {bits.title}
            </div>
          )}
          {stats && <div style={{ marginTop: s.details * 0.4, fontFamily: FONT_MONO, fontSize: s.details, color: accent.soft, whiteSpace: 'nowrap' }}>{stats}</div>}
          {player.strengths.length > 0 && (
            <div
              style={{
                marginTop: s.details * 0.7,
                maxWidth: s.w * 0.9,
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontSize: s.details * 1.15,
                lineHeight: 1.2,
                color: accent.soft,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              <span style={{ fontFamily: FONT_MONO, fontSize: s.details * 0.75, letterSpacing: '0.2em', textTransform: 'uppercase', color: accent.main, marginRight: s.details * 0.5 }}>
                {t('team.lft.poster.strengthsShort')}
              </span>
              {player.strengths.join(' · ')}
            </div>
          )}
          {player.championCount > 0 && player.champions.length > 0 && (
            <div style={{ marginTop: s.champ * 0.32, display: 'flex', gap: s.champ * 0.16 }}>
              {player.champions.slice(0, Math.min(3, player.championCount)).map((c) => (
                <ChampionSquare key={c.key} src={championArtUrl('icon', c.key, version)} size={s.champ} accent={accent} radius={s.champ * 0.16} edge={Math.max(1, s.champ * 0.03)} />
              ))}
            </div>
          )}
        </div>
      </div>
      {award && <SeatFrame frame={player.frame!} w={s.w} h={s.h} />}
    </div>
  )
}

function SeatWanted({ role, accent, t, s, info }: { role: LftRole; accent: LftAccent; t: LftPosterProps['t']; s: SeatSizes; info?: LftSeatInfo }) {
  const bar = s.plus * 0.07
  const min = info?.minRank ?? null
  const text = info?.text ?? ''
  // With a minimum rank or a text under it, the « + » shrinks a little so all of it fits the seat.
  const plus = min || text ? s.plus * 0.82 : s.plus
  return (
    <div
      {...zone(`seat:${role}`)}
      style={{
        position: 'relative',
        width: s.w,
        height: s.h,
        borderRadius: 10,
        border: `2px dashed ${alpha(accent.main, 0.8)}`,
        background: `radial-gradient(ellipse 70% 45% at 50% 42%, ${alpha(accent.main, 0.2)}, transparent 75%), linear-gradient(180deg, ${alpha(accent.deep, 0.85)}, rgba(11,8,5,0.9))`,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: plus,
          height: plus,
          borderRadius: '50%',
          border: `2px solid ${accent.main}`,
          background: 'rgba(11,8,5,0.6)',
          boxShadow: `0 0 ${plus * 0.3}px ${alpha(accent.main, 0.45)}, inset 0 0 ${plus * 0.2}px ${alpha(accent.main, 0.25)}`,
        }}
      >
        <div style={abs({ left: '50%', top: '50%', width: plus * 0.46, height: bar, marginLeft: -plus * 0.23, marginTop: -bar / 2, borderRadius: bar, background: accent.bright })} />
        <div style={abs({ left: '50%', top: '50%', width: bar, height: plus * 0.46, marginLeft: -bar / 2, marginTop: -plus * 0.23, borderRadius: bar, background: accent.bright })} />
      </div>
      <div style={{ marginTop: plus * 0.24 }}>
        <RoleIcon role={role} size={s.roleIcon} color={accent.main} />
      </div>
      <div style={{ marginTop: s.roleText * 0.3, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: s.roleText, lineHeight: 1, letterSpacing: '0.12em', textTransform: 'uppercase', color: accent.bright, paddingLeft: '0.12em' }}>
        {roleName(t, role)}
      </div>
      <Kicker accent={accent} size={s.label} style={{ marginTop: s.label * 0.7, paddingLeft: '0.26em' }}>{t('team.lft.poster.wanted')}</Kicker>
      {min && (
        <div style={{ marginTop: s.label * 0.6, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <RankEmblem tier={min.tier} width={s.emblem * 0.42} />
          <div style={{ marginTop: -s.label * 0.2, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: s.label * 1.35, lineHeight: 1, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#F7EEDC', whiteSpace: 'nowrap' }}>
            {minRankLabel(min, tierName(t))}
          </div>
        </div>
      )}
      {text && (
        <div style={{ marginTop: s.label * 0.6, maxWidth: s.w * 0.88, fontFamily: FONT_MONO, fontSize: s.label * 1.05, lineHeight: 1.25, color: '#E8DCC2', textAlign: 'center', overflowWrap: 'anywhere' }}>
          {text}
        </div>
      )}
    </div>
  )
}

function SeatOpen({ role, t, s }: { role: LftRole; t: LftPosterProps['t']; s: SeatSizes }) {
  return (
    <div
      {...zone(`seat:${role}`)}
      style={{
        width: s.w,
        height: s.h,
        borderRadius: 10,
        border: '1px solid rgba(255,255,255,0.1)',
        background: 'rgba(11,8,5,0.55)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: 0.55,
        boxSizing: 'border-box',
      }}
    >
      <RoleIcon role={role} size={s.roleIcon} color="#8F8470" />
      <div style={{ marginTop: s.roleText * 0.3, fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: s.roleText * 0.85, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#8F8470' }}>
        {roleName(t, role)}
      </div>
      <div style={{ marginTop: s.label * 0.6, fontFamily: FONT_MONO, fontSize: s.label, letterSpacing: '0.24em', textTransform: 'uppercase', color: '#8F8470' }}>{t('team.lft.poster.seatTaken')}</div>
    </div>
  )
}

function Seats({ players, wanted, accent, version, t, s, gap, design, seatInfo }: LftPosterProps & { s: SeatSizes; gap: number }) {
  return (
    <div style={{ display: 'flex', gap }}>
      {lobbySeats(players.map((p) => ({ ...p, seat: p.role })), wanted).map((seat) =>
        seat.kind === 'player' ? (
          <SeatPlayer key={seat.role} player={seat.player} accent={accent} version={version} t={t} s={s} design={design} />
        ) : seat.kind === 'wanted' ? (
          <SeatWanted key={seat.role} role={seat.role} accent={accent} t={t} s={s} info={seatInfo?.[seat.role]} />
        ) : (
          <SeatOpen key={seat.role} role={seat.role} t={t} s={s} />
        ),
      )}
    </div>
  )
}

function lobbyTitle(t: LftPosterProps['t'], wanted: number): string {
  return wanted > 0 ? t('team.lft.poster.multiTitle', { count: wanted }) : t('team.lft.poster.multiTitleNone')
}

/** "EUW ◆ Je cherche SLE ◆ Langues FR, EN". */
function LobbySubline({ region, content, accent, t, size }: Pick<LftPosterProps, 'region' | 'content' | 'accent' | 't'> & { size: number }) {
  const items = [
    region && { id: 'region', label: null, value: region },
    content.lookingFor && { id: 'lookingFor', label: t('team.lft.poster.lookingForMulti'), value: content.lookingFor },
    content.languages && { id: 'languages', label: t('team.lft.poster.languages'), value: content.languages },
  ].filter(Boolean) as Array<{ id: string; label: string | null; value: string }>
  if (items.length === 0) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: size * 0.9, whiteSpace: 'nowrap' }}>
      {items.map((i, n) => (
        <div key={i.id} style={{ display: 'flex', alignItems: 'center', gap: size * 0.9 }}>
          {n > 0 && <span style={{ width: size * 0.32, height: size * 0.32, transform: 'rotate(45deg)', background: accent.main, display: 'inline-block' }} />}
          <span {...zone(i.id)} style={{ display: 'inline-flex', alignItems: 'baseline', gap: size * 0.45 }}>
            {i.label && <span style={{ fontFamily: FONT_MONO, fontSize: size * 0.62, fontWeight: 700, letterSpacing: '0.22em', textTransform: 'uppercase', color: TEXT_DIM }}>{i.label}</span>}
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: size, letterSpacing: i.label ? '0.02em' : '0.1em', color: i.label ? accent.soft : '#F7EEDC' }}>{i.value}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** "Points forts recherchés  a · b  ◆  Minimum requis  c / d". */
function ProfileLine({ profile, accent, t, size }: Pick<LftPosterProps, 'profile' | 'accent' | 't'> & { size: number }) {
  if (profile.strengths.length === 0 && profile.required.length === 0) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: size * 1.1, maxWidth: '92%', overflow: 'hidden' }}>
      <TraitLine zone="wanted" label={t('team.lft.poster.wantedStrengths')} items={profile.strengths} accent={accent} size={size} />
      {profile.strengths.length > 0 && profile.required.length > 0 && (
        <span style={{ width: size * 0.3, height: size * 0.3, transform: 'rotate(45deg)', background: accent.main, flexShrink: 0 }} />
      )}
      <TraitLine zone="required" label={t('team.lft.poster.required')} items={profile.required} accent={accent} size={size} separator=" / " />
    </div>
  )
}

const hasProfile = (p: LftPosterProps['profile']) => p.strengths.length > 0 || p.required.length > 0

/** The empty parts of the lobby's header, as boxes right of it (absolute: they never move the picture). */
function LobbyHeaderGhosts({ props, top, rowH, x, w }: { props: LftPosterProps; top: [subline: number, profile: number]; rowH: [number, number]; x: number; w: number }) {
  if (!props.editor) return null
  const sub = [!props.region && 'region', !props.content.lookingFor && 'lookingFor', !props.content.languages && 'languages'].filter(Boolean) as string[]
  const prof = [props.profile.strengths.length === 0 && 'wanted', props.profile.required.length === 0 && 'required'].filter(Boolean) as string[]
  return (
    <>
      {sub.map((id, i) => <Ghost key={id} id={id} on style={{ left: x + i * (w + 12), top: top[0], width: w, height: rowH[0] }} />)}
      {prof.map((id, i) => <Ghost key={id} id={id} on style={{ left: x + i * (w + 12), top: top[1], width: w, height: rowH[1] }} />)}
    </>
  )
}

function LobbyBackground({ players, accent, version, design, width }: Pick<LftPosterProps, 'players' | 'accent' | 'version' | 'design'> & { width: number }) {
  const main = players[0]?.champions[0]
  return (
    <>
      <ArtLayer design={design} accent={accent} art={players[0]?.artKey || main ? splashArt(players[0]?.artKey ?? main!.key, version, players[0]?.skin ?? 0) : null} position={FACE_POSITION} coverStyle={{ filter: 'blur(10px) saturate(1.1)', transform: 'scale(1.08)', opacity: 0.55 }} width={width} />
      <Shade style={{ background: 'linear-gradient(180deg, rgba(11,8,5,0.9) 0%, rgba(11,8,5,0.62) 30%, rgba(11,8,5,0.7) 70%, rgba(11,8,5,0.95) 100%)' }} />
      <Shade style={{ background: `radial-gradient(ellipse 55% 40% at 50% 55%, ${alpha(accent.main, 0.14)}, transparent 75%)` }} />
    </>
  )
}

const BANNER_SEATS: SeatSizes = { w: 300, h: 590, name: [50, 28], tag: 17, emblem: 150, rank: 30, details: 15, champ: 52, badge: 56, plus: 156, roleIcon: 56, roleText: 40, label: 17 }
const CARD_SEATS: SeatSizes = { w: 194, h: 322, name: [32, 17], tag: 11, emblem: 92, rank: 19, details: 10, champ: 32, badge: 34, plus: 92, roleIcon: 32, roleText: 24, label: 11 }

function BottomGhosts({ props, tags, message, discord }: { props: LftPosterProps; tags: CSSProperties; message: CSSProperties; discord: CSSProperties }): ReactNode {
  const { content, editor } = props
  return (
    <>
      <Ghost id="tags" on={editor && content.tags.length === 0} style={tags} />
      <Ghost id="message" on={editor && !content.message} style={message} />
      <Ghost id="discord" on={editor && !content.discord} style={discord} />
    </>
  )
}

function LobbyBanner(props: LftPosterProps) {
  const { content, accent, t, wanted } = props
  const { width, height } = LFT_FORMATS.banner
  return (
    <PosterRoot width={width} height={height}>
      <LobbyBackground {...props} width={width} />
      {props.design.show.frame && <Frame accent={accent} inset={30} />}
      <div style={abs({ left: 0, right: 0, top: 62, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 })}>
        <Kicker zone="kicker" accent={accent} size={20} style={{ paddingLeft: '0.26em' }}>{props.design.kicker || t('team.lft.poster.multiKicker')}</Kicker>
        <div {...zone('title')} style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 86, lineHeight: 1, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#F7EEDC', textShadow: '0 4px 24px rgba(0,0,0,0.8)' }}>
          {props.design.title || lobbyTitle(t, wanted.length)}
        </div>
        <LobbySubline {...props} size={30} />
        <ProfileLine {...props} size={24} />
      </div>
      <LobbyHeaderGhosts props={props} top={[196, 236]} rowH={[34, 28]} x={1500} w={150} />
      <div style={abs({ left: 0, right: 0, top: hasProfile(props.profile) ? 300 : 268, display: 'flex', justifyContent: 'center' })}>
        <Seats {...props} s={hasProfile(props.profile) ? { ...BANNER_SEATS, h: 562 } : BANNER_SEATS} gap={26} />
      </div>
      <div style={abs({ left: 0, right: 0, bottom: 72, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 })}>
        <TagPills zone="tags" tags={content.tags} accent={accent} size={20} style={{ justifyContent: 'center' }} />
        <MessageBox zone="message" text={content.message} accent={accent} size={22} lines={2} style={{ maxWidth: 900 }} />
      </div>
      <div style={abs({ left: 80, bottom: 76 })}>
        <DiscordLine zone="discord" handle={content.discord} accent={accent} size={28} t={t} />
      </div>
      <BottomGhosts
        props={props}
        tags={{ left: 760, bottom: content.message ? 170 : 72, width: 400, height: 42 }}
        message={{ left: 510, bottom: 72, width: 900, height: 66 }}
        discord={{ left: 80, bottom: 76, width: 320, height: 40 }}
      />
      <Watermark size={44} style={abs({ right: 80, bottom: 70 })} />
    </PosterRoot>
  )
}

function LobbyCard(props: LftPosterProps) {
  const { content, accent, t, wanted } = props
  const { width, height } = LFT_FORMATS.card
  return (
    <PosterRoot width={width} height={height}>
      <LobbyBackground {...props} width={width} />
      {props.design.show.frame && <Frame accent={accent} inset={16} gap={6} diamond={9} />}
      <div style={abs({ left: 0, right: 0, top: 34, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 })}>
        <Kicker zone="kicker" accent={accent} size={12} style={{ paddingLeft: '0.26em' }}>{props.design.kicker || t('team.lft.poster.multiKicker')}</Kicker>
        <div {...zone('title')} style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 46, lineHeight: 1, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#F7EEDC', textShadow: '0 3px 16px rgba(0,0,0,0.8)' }}>
          {props.design.title || lobbyTitle(t, wanted.length)}
        </div>
        <LobbySubline {...props} size={17} />
        <ProfileLine {...props} size={13} />
      </div>
      <LobbyHeaderGhosts props={props} top={[104, 126]} rowH={[20, 16]} x={940} w={80} />
      <div style={abs({ left: 0, right: 0, top: hasProfile(props.profile) ? 156 : 140, display: 'flex', justifyContent: 'center' })}>
        <Seats {...props} s={hasProfile(props.profile) ? { ...CARD_SEATS, h: 308 } : CARD_SEATS} gap={14} />
      </div>
      <div style={abs({ left: 0, right: 0, top: 478, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9 })}>
        <TagPills zone="tags" tags={content.tags} accent={accent} size={12} style={{ justifyContent: 'center' }} />
        <MessageBox zone="message" text={content.message} accent={accent} size={13} lines={1} style={{ maxWidth: 640 }} />
      </div>
      <div style={abs({ left: 44, bottom: 32 })}>
        <DiscordLine zone="discord" handle={content.discord} accent={accent} size={16} t={t} />
      </div>
      <BottomGhosts
        props={props}
        tags={{ left: 480, top: 478, width: 240, height: 24 }}
        message={{ left: 280, top: content.tags.length ? 512 : 478, width: 640, height: 34 }}
        discord={{ left: 44, bottom: 32, width: 200, height: 24 }}
      />
      <Watermark size={22} style={abs({ right: 42, bottom: 28 })} />
    </PosterRoot>
  )
}
