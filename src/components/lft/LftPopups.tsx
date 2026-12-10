/**
 * Lot 22 (DECISIONS 03/12): the editor's pop-ups, one per kind of zone, plus
 * the bar's « Style ▾ » and « Rangs ▾ ». Everything writes into the draft at
 * once: the picture changes as you type.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ImageUp, Loader2, RefreshCw, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { RoleGlyph } from '@/components/team/RoleGlyph'
import { CardPatternThumb } from '@/components/team/CardLookButton'
import { DEFAULT_FRAME_URLS } from '@/components/team/cardBackgrounds'
import { AWARD_FRAME_URLS } from '@/components/team/AwardFrame'
import { ddragonSkins } from '@/components/team/CardSkinDialog'
import { cn } from '@/lib/utils'
import {
  assignSeat, championArtUrl, cleanLine, joinLobby, leaveLobby, LFT_LIMITS, LFT_ROLES, LFT_TRAITS, parseTags, toggleTag, type LftRole,
} from '@/lib/lftCore'
import { CARD_BACKGROUNDS, CARD_LOOK_LIMITS, DEFAULT_FRAMES, sanitizeCardLook, type CardLook } from '@/lib/cardLookCore'
import { APEX_TIERS, DIVISIONS, rankEmblemUrl, rankLabel, TIERS, type PlayerPeaks, type PlayerRanks, type QueueRank, type Tier } from '@/lib/rankCore'
import { addFreeTrait, cardRankSetting, minutesAgo, pickShownRank, type LftQueue, type LftRankSetting } from '@/lib/lftEditorCore'
import { skinLocale, skinTiles, type SkinTile } from '@/lib/cardChampionView'
import type { AwardFrameId } from '@/lib/cardAwardCore'
import type { TeamMember } from '@/lib/ipc'
import { ASCEND_BACKDROPS, backdropSrc } from './LftPoster'
import { BackgroundPicker } from '@/components/backgrounds/BackgroundPicker'
import { hostedCutouts } from './LftCardPicker'
import { fundamentalCatalog, fundamentalLabel, isFundamentalId } from './fundamentals'
import { DEFAULT_DESIGN, PROFILE_MAX, SEAT_TEXT_MAX, type CardOptions, type Draft, type PosterLang } from './lftDraft'
import { CheckPill, Popup, Row, Seg } from './LftEditor'
import type { LftBackdrop, LftCardFrame, LftDesign, LftPlayerView } from './types'
import type { SkinChoice } from './useLftData'
import type { Box } from '@/lib/lftEditorCore'

/** What every pop-up reads and changes. */
export interface EditorCtx {
  draft: Draft
  set: (patch: Partial<Draft>) => void
  update: (fn: (d: Draft) => Draft) => void
  setDesign: (patch: Partial<LftDesign>) => void
  members: TeamMember[]
  memberById: Map<string, TeamMember>
  players: LftPlayerView[]
  /** Ranks read for a member (Solo/Duo and Flex), null when unknown. */
  ranksOf: (memberId: string) => PlayerRanks | null
  /** The season's peaks of a member (this PC's readings), null when unknown. */
  peaksOf: (memberId: string) => PlayerPeaks | null
  /** When a member's rank was read. */
  readAt: (memberId: string) => number | null
  ranksLoading: boolean
  reloadRanks: (() => void) | null
  /** A member with an Ascend account (a guest has none). */
  hasAccount: (memberId: string) => boolean
  /** The award frame a member won (Lobby), null when none. */
  awardFrame: (memberId: string) => AwardFrameId | null
  /** The member's liseré at the Lobby (award frame, else the default one). */
  lobbyFrame: (memberId: string) => LftCardFrame
  version: string
  posterT: (key: string, opts?: Record<string, unknown>) => string
  wanted: LftRole[]
}

const roleLabel = (t: (k: string) => string, r: LftRole) => t(`team.roster.roles.${r}`)
const tierLabel = (t: (k: string) => string) => (tier: Tier) => t(`team.lft.tiers.${tier}`)

function Footer({ left, onOk, children }: { left?: ReactNode; onOk: () => void; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <>
      {left}
      <span className="ml-auto flex items-center gap-2">
        {children}
        <button type="button" onClick={onOk} className="h-7 rounded-md bg-hextech-gold px-3 text-xs font-bold text-hextech-black hover:bg-hextech-gold-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          {t('team.lft.editor.ok')}
        </button>
      </span>
    </>
  )
}

function GhostButton({ onClick, children, disabled }: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="h-7 rounded-md border border-hextech-border-dim px-2.5 text-xs text-hextech-text hover:border-hextech-border hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:opacity-40">
      {children}
    </button>
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-hextech-text">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  )
}

function RoleButtons({ value, onChange, disabled, label }: { value: LftRole | null; onChange: (r: LftRole) => void; disabled?: (r: LftRole) => string | null; label: string }) {
  const { t } = useTranslation()
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {LFT_ROLES.map((r) => {
        const why = disabled?.(r) ?? null
        return (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={value === r}
            disabled={!!why}
            title={why ?? roleLabel(t, r)}
            onClick={() => onChange(r)}
            className={cn(
              'flex h-8 w-8 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:cursor-not-allowed disabled:opacity-35',
              value === r ? 'border-hextech-gold bg-hextech-gold/15 text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text-dim hover:text-hextech-text-bright',
            )}
          >
            <RoleGlyph role={r} className="h-4 w-4" />
          </button>
        )
      })}
    </div>
  )
}

// ── Texts ──────────────────────────────────────────────────────────────────

/** One line or a short text, written straight onto the picture. */
export function TextPopup({ anchor, title, value, max, placeholder, multiline, onChange, onClose, extra }: {
  anchor: Box
  title: string
  value: string
  max: number
  placeholder?: string
  multiline?: boolean
  onChange: (v: string) => void
  onClose: () => void
  extra?: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => { ref.current?.focus(); ref.current?.select() }, [])
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onClose() } }
  return (
    <Popup anchor={anchor} title={title} label={title} onClose={onClose} width={380}
      footer={<Footer onOk={onClose} left={<GhostButton onClick={() => onChange('')}>{t('team.lft.editor.clear')}</GhostButton>} />}>
      {extra}
      {multiline ? (
        <Textarea ref={ref} value={value} maxLength={max} rows={3} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={enter} className="resize-none" aria-label={title} />
      ) : (
        <Input ref={ref} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={enter} aria-label={title} />
      )}
      <div className="flex items-center justify-between font-mono text-[11px] text-hextech-text-dim">
        <span>{value ? t('team.lft.editor.shown') : t('team.lft.editor.emptyHidden')}</span>
        <span className="tabular-nums">{value.length} / {max}</span>
      </div>
    </Popup>
  )
}

/** Format and kicker: Solo or Multi search, and the small line above. */
export function KickerPopup({ anchor, ctx, onClose, setMode }: { anchor: Box; ctx: EditorCtx; onClose: () => void; setMode: (m: Draft['mode']) => void }) {
  const { t } = useTranslation()
  const { draft } = ctx
  return (
    <TextPopup
      anchor={anchor}
      title={t('team.lft.editor.zones.kicker')}
      value={draft.design.kicker}
      max={LFT_LIMITS.lookingFor}
      placeholder={ctx.posterT(draft.mode === 'multi' ? 'team.lft.poster.multiKicker' : 'team.lft.poster.kicker')}
      onChange={(kicker) => ctx.setDesign({ kicker })}
      onClose={onClose}
      extra={(
        <Row label={t('team.lft.editor.mode')}>
          <Seg label={t('team.lft.editor.mode')} value={draft.mode} onChange={setMode}
            options={[{ value: 'solo', label: t('team.lft.mode.solo') }, { value: 'multi', label: t('team.lft.mode.multi') }]} />
        </Row>
      )}
    />
  )
}

/** The region: read from the players' accounts, shown or not. */
export function RegionPopup({ anchor, ctx, region, onClose }: { anchor: Box; ctx: EditorCtx; region: string | null; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Popup anchor={anchor} title={t('team.lft.editor.zones.region')} label={t('team.lft.editor.zones.region')} onClose={onClose} width={340} footer={<Footer onOk={onClose} />}>
      <div className="flex items-center justify-between">
        <span className="font-display text-2xl font-bold text-hextech-text-bright">{region ?? '—'}</span>
        <Toggle label={t('team.lft.editor.shownOnImage')} checked={ctx.draft.design.show.region} onChange={(v) => ctx.setDesign({ show: { ...ctx.draft.design.show, region: v } })} />
      </div>
      <p className="text-xs leading-relaxed text-hextech-text-dim">{region ? t('team.lft.editor.regionHint') : t('team.lft.editor.regionMixed')}</p>
    </Popup>
  )
}

/** The tags under the picture. */
export function TagsPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const tags = ctx.draft.tags
  const [text, setText] = useState('')
  const full = tags.length >= LFT_LIMITS.tags
  const add = () => { if (text.trim()) { ctx.set({ tags: parseTags([...tags, ...parseTags(text)]) }); setText('') } }
  const presets = ['team5', 'tryhard', 'tournaments', 'scrims', 'duo', 'clash'].map((p) => ctx.posterT(`team.lft.tagPresets.${p}`))
  return (
    <Popup anchor={anchor} title={t('team.lft.editor.zones.tags')} sub={t('team.lft.editor.tagsMax', { max: LFT_LIMITS.tags })} label={t('team.lft.editor.zones.tags')} onClose={onClose} width={380}
      footer={<Footer onOk={() => { add(); onClose() }} left={<span className="font-mono text-[11px] text-hextech-text-dim">{tags.length} / {LFT_LIMITS.tags}</span>} />}>
      <Chips items={tags.map((tag) => ({ key: tag, label: tag }))} onRemove={(k) => ctx.set({ tags: tags.filter((x) => x !== k) })} />
      <Input autoFocus value={text} disabled={full} maxLength={LFT_LIMITS.tag * 2} placeholder={full ? t('team.lft.tagsFull', { max: LFT_LIMITS.tags }) : t('team.lft.editor.enterToAdd')}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add() } }} aria-label={t('team.lft.editor.zones.tags')} />
      <div className="flex flex-wrap gap-1">
        {presets.map((p) => {
          const on = tags.some((x) => x.toLocaleLowerCase() === p.toLocaleLowerCase())
          return (
            <button key={p} type="button" aria-pressed={on} disabled={!on && full} onClick={() => ctx.set({ tags: toggleTag(tags, p) })}
              className={cn('rounded-full border px-2 py-0.5 text-[11px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:opacity-40', on ? 'border-hextech-gold/60 text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text-dim hover:text-hextech-text-bright')}>
              {on ? '✓ ' : '+ '}{p}
            </button>
          )
        })}
      </div>
    </Popup>
  )
}

function Chips({ items, onRemove }: { items: Array<{ key: string; label: string; custom?: boolean }>; onRemove: (key: string) => void }) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <span key={i.key} className={cn('inline-flex items-center gap-1 rounded-full border py-0.5 pl-2.5 pr-1 text-xs text-hextech-gold-bright', i.custom ? 'border-dashed border-hextech-gold/60' : 'border-hextech-gold/50 bg-hextech-gold/10')}>
          {i.label}
          {i.custom && <span className="text-[10px] text-hextech-text-dim">{t('team.lft.editor.custom')}</span>}
          <button type="button" aria-label={t('team.lft.removeTag', { tag: i.label })} onClick={() => onRemove(i.key)} className="rounded-full p-0.5 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  )
}

/**
 * Strengths written freely (DIRECTION « Lot 22, poste recherché, étiquettes
 * libres »): Entrée adds what's typed; the fundamentals are only suggestions,
 * filtered by what's typed, and « Liste ▾ » has them all.
 */
export function FreeTraits({ value, max, lang, onChange, label }: { value: string[]; max: number; lang: PosterLang; onChange: (v: string[]) => void; label: string }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const full = value.length >= max
  const add = (v: string) => { const s = v.trim(); if (s) onChange(addFreeTrait(value, s, max)); setText('') }
  const all = useMemo(() => fundamentalCatalog(lang).flatMap((c) => c.fundamentals), [lang])
  const q = text.trim().toLocaleLowerCase()
  const suggestions = all.filter((f) => !value.includes(f.id) && (!q || f.label.toLocaleLowerCase().includes(q))).slice(0, 6)
  return (
    <div className="space-y-2">
      <Chips items={value.map((v) => ({ key: v, label: fundamentalLabel(v, lang), custom: !isFundamentalId(v) }))} onRemove={(k) => onChange(value.filter((x) => x !== k))} />
      {!full && (
        <div className="flex gap-1.5">
          <Input value={text} maxLength={40} placeholder={t('team.lft.editor.enterToAdd')} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } }} aria-label={label} className="h-8 text-xs" />
          <select value="" aria-label={t('team.lft.editor.list')} onChange={(e) => { if (e.target.value) add(e.target.value) }}
            className="h-8 w-24 shrink-0 rounded-md border border-hextech-border-dim bg-hextech-black/40 px-2 text-xs text-hextech-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
            <option value="">{t('team.lft.editor.list')}</option>
            {fundamentalCatalog(lang).map((c) => (
              <optgroup key={c.id} label={c.label}>
                {c.fundamentals.filter((f) => !value.includes(f.id)).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {!full && suggestions.length > 0 && (
        <div>
          <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-hextech-text-dim">{t('team.lft.editor.suggestions')}</div>
          <div className="flex flex-wrap gap-1">
            {suggestions.map((f) => (
              <button key={f.id} type="button" onClick={() => add(f.id)} className="rounded-full border border-hextech-border-dim px-2 py-0.5 text-[11px] text-hextech-text hover:border-hextech-gold/50 hover:text-hextech-gold-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
                + {f.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** « Points forts recherchés » or « Minimum requis ». */
export function ProfilePopup({ anchor, ctx, which, onClose }: { anchor: Box; ctx: EditorCtx; which: 'strengths' | 'required'; onClose: () => void }) {
  const { t } = useTranslation()
  const title = t(which === 'strengths' ? 'team.lft.editor.zones.wanted' : 'team.lft.editor.zones.required')
  const value = ctx.draft.profile[which]
  return (
    <Popup anchor={anchor} title={title} sub={t('team.lft.editor.freeHint', { max: PROFILE_MAX })} label={title} onClose={onClose} width={420}
      footer={<Footer onOk={onClose} left={<span className="font-mono text-[11px] text-hextech-text-dim">{value.length} / {PROFILE_MAX}</span>} />}>
      <FreeTraits label={title} value={value} max={PROFILE_MAX} lang={ctx.draft.lang} onChange={(v) => ctx.set({ profile: { ...ctx.draft.profile, [which]: v } })} />
      <p className="text-[11px] leading-relaxed text-hextech-text-dim">{t('team.lft.editor.freeNote')}</p>
    </Popup>
  )
}

// ── Rank pieces ────────────────────────────────────────────────────────────

function RankChoice({ ctx, memberId, setting, onSetting, queue }: { ctx: EditorCtx; memberId: string; setting: LftRankSetting; onSetting: (s: LftRankSetting) => void; queue?: LftQueue }) {
  const { t, i18n } = useTranslation()
  const ranks = ctx.ranksOf(memberId)
  const peaks = ctx.peaksOf(memberId)
  const current = pickShownRank(ranks, null, { mode: 'current' }, queue)
  const peak = pickShownRank(ranks, peaks, { mode: 'peak' }, queue)
  const label = (r: QueueRank | null) => (r ? rankLabel(r, { tierName: tierLabel(t), lp: true }) : t('team.lft.editor.noRank'))
  const since = peak.peak && peak.since ? new Date(peak.since).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : null
  const card = (mode: 'current' | 'peak', r: QueueRank | null, sub: string, disabled: boolean) => (
    <button type="button" role="radio" aria-checked={setting.mode === mode} disabled={disabled} onClick={() => onSetting({ ...setting, mode })}
      className={cn('flex min-w-0 flex-1 items-center gap-2 rounded-md border px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:cursor-not-allowed disabled:opacity-40',
        setting.mode === mode ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim hover:border-hextech-border')}>
      {r ? <img src={rankEmblemUrl(r.tier)} alt="" className="h-7 w-8 shrink-0 scale-[2.4] object-contain" /> : <span className="h-7 w-8 shrink-0" />}
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-hextech-text-bright">{t(mode === 'current' ? 'team.lft.editor.rankCurrent' : 'team.lft.editor.rankPeak')}</span>
        <span className="block text-[11px] leading-tight text-hextech-text-dim">{sub}</span>
      </span>
    </button>
  )
  return (
    <div className="space-y-1.5">
      <div role="radiogroup" aria-label={t('team.lft.editor.rank')} className="flex gap-1.5">
        {card('current', current.rank, label(current.rank), false)}
        {card('peak', peak.peak ? peak.rank : null, peak.peak ? (peak.season ? t('team.lft.editor.peakSeason', { rank: label(peak.rank) }) : label(peak.rank)) : t('team.lft.editor.peakUnknown'), !peak.peak)}
      </div>
      <p className="text-[11px] leading-relaxed text-hextech-text-dim">{peak.season ? t('team.lft.editor.peakHintSeason') : since ? t('team.lft.editor.peakHint', { since }) : t('team.lft.editor.peakNone')}</p>
    </div>
  )
}

function StatsChoice({ setting, onSetting, apex }: { setting: LftRankSetting; onSetting: (s: LftRankSetting) => void; apex: boolean }) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex flex-wrap gap-1.5', !setting.stats && 'opacity-50')}>
      <CheckPill checked={apex || setting.lp} disabled={apex || !setting.stats} onChange={(lp) => onSetting({ ...setting, lp })} title={apex ? t('team.lft.editor.lpInRankHint') : undefined}>
        {apex ? t('team.lft.editor.lpInRank') : 'LP'}
      </CheckPill>
      <CheckPill checked={setting.winRate} disabled={!setting.stats} onChange={(winRate) => onSetting({ ...setting, winRate })}>{t('team.lft.editor.winRate')}</CheckPill>
      <CheckPill checked={setting.games} disabled={!setting.stats} onChange={(games) => onSetting({ ...setting, games })}>{t('team.lft.editor.games')}</CheckPill>
    </div>
  )
}

// ── Lobby card ─────────────────────────────────────────────────────────────

/** Champion and skin of the card's art: « Auto » or one of the player's 5 champions, then a skin with a cut-out. */
function ArtPicker({ player, value, version, onChange }: { player: LftPlayerView; value: SkinChoice | null; version: string; onChange: (v: SkinChoice | null) => void }) {
  const { t, i18n } = useTranslation()
  const locale = skinLocale(i18n.language)
  const champions = player.champions.slice(0, 5)
  const key = value?.key ?? null
  const [tiles, setTiles] = useState<SkinTile[] | null>(null)
  useEffect(() => {
    if (!key) { setTiles([]); return }
    let alive = true
    setTiles(null)
    void Promise.all([hostedCutouts(key, locale), ddragonSkins(key, locale)]).then(([hosted, all]) => {
      if (alive) setTiles(skinTiles(hosted, all.length ? all : hosted.map((s) => ({ num: s.num, name: s.name }))).withCutout)
    })
    return () => { alive = false }
  }, [key, locale])
  const tile = (on: boolean) => cn('h-9 w-9 overflow-hidden rounded-md border-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', on ? 'border-hextech-gold' : 'border-transparent hover:border-hextech-gold/40')
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={cn(tile(!value), 'bg-hextech-black text-[10px] font-semibold text-hextech-text')}>{t('team.lft.card.auto')}</button>
      {champions.map((c) => (
        <button key={c.key} type="button" aria-pressed={key === c.key} title={c.name} onClick={() => onChange({ key: c.key, num: 0 })} className={tile(key === c.key)}>
          <img src={championArtUrl('icon', c.key, version)} alt={c.name} className="h-full w-full object-cover" />
        </button>
      ))}
      {value && (
        <select value={value.num} aria-label={t('team.lft.card.skin')} onChange={(e) => onChange({ key: value.key, num: Number(e.target.value) })}
          className="h-8 max-w-[9rem] rounded-md border border-hextech-border-dim bg-hextech-black/40 px-2 text-xs text-hextech-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
          <option value={0}>{t('team.lft.editor.baseSkin')}</option>
          {(tiles ?? []).filter((s) => s.num !== 0).map((s) => <option key={s.num} value={s.num}>{s.name ?? `#${s.num}`}</option>)}
        </select>
      )}
    </div>
  )
}

function FrameThumbs({ value, award, onChange }: { value: LftCardFrame | null; award: AwardFrameId | null; onChange: (f: LftCardFrame | 'none') => void }) {
  const { t } = useTranslation()
  const options: Array<{ id: LftCardFrame | 'none'; url: string | null; label: string }> = [
    ...DEFAULT_FRAMES.map((f) => ({ id: f, url: DEFAULT_FRAME_URLS[f], label: t(`team.cardLook.defaultFrame.${f}`) })),
    ...(award ? [{ id: award, url: AWARD_FRAME_URLS[award], label: t('team.lft.editor.awardFrame') }] : []),
    { id: 'none' as const, url: null, label: t('team.lft.editor.noFrame') },
  ]
  return (
    <div role="radiogroup" aria-label={t('team.lft.editor.frame')} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = (value ?? 'none') === o.id
        return (
          <button key={o.id} type="button" role="radio" aria-checked={on} title={o.label} onClick={() => onChange(o.id)}
            className={cn('relative h-12 w-8 overflow-hidden rounded border-2 bg-[#1d160d] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', on ? 'border-hextech-gold' : 'border-hextech-border-dim hover:border-hextech-border')}>
            {o.url ? <img src={o.url} alt="" className="absolute inset-0 h-full w-full" /> : <X className="absolute inset-0 m-auto h-3.5 w-3.5 text-hextech-text-dim" />}
          </button>
        )
      })}
    </div>
  )
}

/** A player's lobby card: seat, name, liseré, art, rank and stats, champions, strengths. */
export function CardPopup({ anchor, ctx, memberId, onClose }: { anchor: Box; ctx: EditorCtx; memberId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const { draft } = ctx
  const player = ctx.players.find((p) => p.id === memberId)
  const member = ctx.memberById.get(memberId)
  if (!player || !member) return null
  const opts: CardOptions = draft.cards[memberId] ?? {}
  const setOpts = (patch: Partial<CardOptions>) => ctx.update((d) => ({ ...d, cards: { ...d.cards, [memberId]: { ...(d.cards[memberId] ?? {}), ...patch } } }))
  const account = ctx.hasAccount(memberId)
  const setting = cardRankSetting(opts.rank, draft.design.ranks)
  // 05/12: the stats line is the same on every card: changed here, it changes for all of them.
  const setStats = (s: LftRankSetting) => ctx.setDesign({ ranks: { ...draft.design.ranks, stats: s.stats, lp: s.lp, winRate: s.winRate, games: s.games } })
  const apex = !!player.rank && APEX_TIERS.has(player.rank.tier)
  const seat = draft.seats[memberId] ?? player.role
  const traits = draft.traits[memberId] ?? { strengths: [], weaknesses: [] }
  const others = ctx.members.filter((m) => m.id !== memberId)
  // Another player in this seat: a seated one swaps seats with this one, a free one takes this one's place.
  const swapTo = (otherId: string) => {
    ctx.update((d) => {
      const theirs = d.seats[otherId]
      const seats = { ...d.seats }
      if (theirs) {
        seats[otherId] = seat
        seats[memberId] = theirs
      } else {
        delete seats[memberId]
        seats[otherId] = seat
      }
      return { ...d, seats }
    })
    if (!draft.seats[otherId]) onClose()
  }
  const title = t('team.lft.editor.cardOf', { name: player.name })
  return (
    <Popup anchor={anchor} title={title} sub={t(account ? 'team.lft.editor.ascendAccount' : 'team.lft.editor.guest')} label={title} onClose={onClose} width={460}
      footer={(
        <Footer onOk={onClose} left={<GhostButton onClick={() => { ctx.set({ seats: leaveLobby(draft.seats, memberId) }); onClose() }}>{t('team.lft.editor.removeCard')}</GhostButton>}>
          <button type="button" onClick={() => ctx.update((d) => ({ ...d, design: { ...d.design, ranks: setting }, cards: Object.fromEntries(Object.entries(d.cards).map(([id, c]) => [id, { ...c, rank: undefined }])) }))}
            className="text-xs text-hextech-gold-bright underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
            {t('team.lft.editor.rankForAll')}
          </button>
        </Footer>
      )}>
      <Row label={t('team.lft.editor.place')}>
        <div className="flex flex-wrap items-center gap-2">
          <RoleButtons label={t('team.lft.editor.place')} value={seat} onChange={(r) => ctx.set({ seats: assignSeat(draft.seats, memberId, r) })} />
          {others.length > 0 && (
            <select value="" aria-label={t('team.lft.editor.swapPlayer')} onChange={(e) => { if (e.target.value) swapTo(e.target.value) }}
              className="h-8 max-w-[9rem] rounded-md border border-hextech-border-dim bg-hextech-black/40 px-2 text-xs text-hextech-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
              <option value="">{player.name} ▾</option>
              {others.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          )}
        </div>
      </Row>
      <Row label={t('team.lft.editor.name')}>
        <div className="text-sm text-hextech-text-bright">{player.name} <span className="text-xs text-hextech-text-dim">{t(account ? 'team.lft.editor.ascendName' : 'team.lft.editor.lolName')}</span></div>
        {account && (
          <div className="mt-1"><Toggle label={t('team.lft.editor.riotIdSmall')} checked={opts.riotId !== false} onChange={(riotId) => setOpts({ riotId })} /></div>
        )}
      </Row>
      <Row label={t('team.lft.editor.frame')}>
        <FrameThumbs value={opts.frame === 'none' ? null : opts.frame ?? ctx.lobbyFrame(memberId)} award={ctx.awardFrame(memberId)} onChange={(frame) => setOpts({ frame })} />
      </Row>
      <Row label={t('team.lft.editor.art')}>
        <ArtPicker player={player} value={draft.skins[memberId] ?? null} version={ctx.version}
          onChange={(v) => ctx.update((d) => { const skins = { ...d.skins }; if (v) skins[memberId] = v; else delete skins[memberId]; return { ...d, skins } })} />
        <div className="mt-1.5">
          <Seg size="xs" label={t('team.lft.editor.cardBackground')} value={opts.art ?? 'common'} onChange={(v) => setOpts({ art: v === 'common' ? undefined : v })}
            options={[{ value: 'common', label: t('team.lft.editor.asOthers') }, { value: 'splash', label: t('team.lft.editor.championArt') }, { value: 'pattern', label: t('team.lft.design.pattern') }]} />
        </div>
      </Row>
      <Row label={t('team.lft.editor.rank')} aside={<Toggle label={t('team.lft.editor.show')} checked={setting.mode !== 'hidden'} onChange={(v) => setOpts({ rank: { ...setting, mode: v ? 'current' : 'hidden' } })} />}>
        {setting.mode !== 'hidden' && <RankChoice ctx={ctx} memberId={memberId} setting={setting} onSetting={(rank) => setOpts({ rank })} />}
      </Row>
      <Row label={t('team.lft.editor.stats')} aside={<Toggle label={t('team.lft.editor.show')} checked={setting.stats} onChange={(stats) => setStats({ ...setting, stats })} />}>
        <StatsChoice setting={setting} onSetting={setStats} apex={apex} />
        <p className="mt-1 text-[11px] text-hextech-text-dim">{t('team.lft.editor.statsForAll')}</p>
      </Row>
      <Row label={t('team.lft.editor.champions')}>
        <Seg label={t('team.lft.editor.champions')} value={String(opts.champions ?? 3) as '0' | '1' | '2' | '3'} onChange={(v) => setOpts({ champions: Number(v) })}
          options={['0', '1', '2', '3'].map((v) => ({ value: v as '0' | '1' | '2' | '3', label: v }))} />
      </Row>
      <Row label={t('team.lft.editor.strengths')}>
        <FreeTraits label={t('team.lft.editor.strengths')} value={traits.strengths} max={LFT_TRAITS.strengths} lang={draft.lang}
          onChange={(strengths) => ctx.update((d) => ({ ...d, traits: { ...d.traits, [memberId]: { ...traits, strengths } } }))} />
      </Row>
    </Popup>
  )
}

// ── Searched seat ──────────────────────────────────────────────────────────

/** « Poste recherché »: the role, a minimum rank, a short text; or a player to put in the seat. */
export function SeatPopup({ anchor, ctx, role, onClose }: { anchor: Box; ctx: EditorCtx; role: LftRole; onClose: () => void }) {
  const { t } = useTranslation()
  const { draft } = ctx
  const wanted = ctx.wanted.includes(role)
  const info = draft.seatInfo[role] ?? { minRank: null, text: '' }
  const setInfo = (patch: Partial<typeof info>) => ctx.update((d) => ({ ...d, seatInfo: { ...d.seatInfo, [role]: { ...(d.seatInfo[role] ?? { minRank: null, text: '' }), ...patch } } }))
  const taken = (r: LftRole) => Object.values(draft.seats).includes(r)
  const moveTo = (r: LftRole) => ctx.update((d) => {
    if (r === role) return d
    const seatInfo = { ...d.seatInfo, [r]: d.seatInfo[role] ?? { minRank: null, text: '' } }
    delete seatInfo[role]
    return { ...d, unwanted: [...d.unwanted.filter((x) => x !== r && x !== role), role], seatInfo }
  })
  const free = ctx.members.filter((m) => !draft.seats[m.id])
  const index = ctx.wanted.indexOf(role)
  const min = info.minRank
  const tierName = tierLabel(t)
  const title = t(wanted ? 'team.lft.editor.wantedSeat' : 'team.lft.editor.openSeat')
  return (
    <Popup anchor={anchor} title={title} sub={wanted ? t('team.lft.editor.seatOf', { n: index + 1, total: ctx.wanted.length }) : roleLabel(t, role)} label={title} onClose={onClose} width={400}
      footer={(
        <Footer onOk={onClose} left={wanted
          ? <GhostButton onClick={() => { ctx.set({ unwanted: [...draft.unwanted, role] }); onClose() }}>{t('team.lft.editor.removeSeat')}</GhostButton>
          : <GhostButton onClick={() => ctx.set({ unwanted: draft.unwanted.filter((x) => x !== role) })}>{t('team.lft.editor.searchSeat')}</GhostButton>}>
          {free.length > 0 && (
            <select value="" aria-label={t('team.lft.editor.putPlayer')} onChange={(e) => { const m = ctx.memberById.get(e.target.value); if (m) { ctx.set({ seats: assignSeat(joinLobby(draft.seats, m), m.id, role) }); onClose() } }}
              className="h-7 max-w-[10rem] rounded-md border border-hextech-border-dim bg-hextech-black/40 px-2 text-xs text-hextech-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
              <option value="">{t('team.lft.editor.putPlayer')}</option>
              {free.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
            </select>
          )}
        </Footer>
      )}>
      {wanted ? (
        <>
          <Row label={t('team.lft.editor.role')}>
            <RoleButtons label={t('team.lft.editor.role')} value={role} onChange={moveTo} disabled={(r) => (r !== role && taken(r) ? t('team.lft.editor.seatTakenBy') : null)} />
          </Row>
          <Row label={t('team.lft.editor.minRank')}>
            <Seg label={t('team.lft.editor.minRank')} value={min ? 'pick' : 'none'} onChange={(v) => setInfo({ minRank: v === 'none' ? null : { tier: 'DIAMOND', division: 'IV' } })}
              options={[{ value: 'none', label: t('team.lft.editor.none') }, { value: 'pick', label: t('team.lft.editor.choose') }]} />
            {min && (
              <div className="mt-2 space-y-2">
                <div role="radiogroup" aria-label={t('team.lft.editor.minRank')} className="flex flex-wrap gap-1">
                  {TIERS.map((tier) => (
                    <button key={tier} type="button" role="radio" aria-checked={min.tier === tier} title={tierName(tier)}
                      onClick={() => setInfo({ minRank: { tier, division: APEX_TIERS.has(tier) ? null : min.division ?? 'IV' } })}
                      className={cn('h-7 w-7 overflow-hidden rounded border focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', min.tier === tier ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim')}>
                      <img src={rankEmblemUrl(tier)} alt={tierName(tier)} className="h-full w-full scale-[2.6] object-contain" />
                    </button>
                  ))}
                </div>
                {!APEX_TIERS.has(min.tier) && (
                  <Seg size="xs" label={t('team.lft.editor.division')} value={min.division ?? 'IV'} onChange={(division) => setInfo({ minRank: { ...min, division } })}
                    options={DIVISIONS.map((d) => ({ value: d, label: d }))} />
                )}
                <p className="text-[11px] text-hextech-text-dim">{t('team.lft.editor.minRankHint')}</p>
              </div>
            )}
          </Row>
          <Row label={t('team.lft.editor.text')}>
            <Input value={info.text} maxLength={SEAT_TEXT_MAX} placeholder={t('team.lft.editor.seatTextPlaceholder')} aria-label={t('team.lft.editor.text')}
              onChange={(e) => setInfo({ text: cleanLine(e.target.value, SEAT_TEXT_MAX) })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onClose() } }} />
            <div className="mt-1 font-mono text-[11px] text-hextech-text-dim">{t('team.lft.editor.optional')} · {info.text.length} / {SEAT_TEXT_MAX}</div>
          </Row>
        </>
      ) : (
        <p className="text-xs leading-relaxed text-hextech-text-dim">{t('team.lft.editor.openSeatHint')}</p>
      )}
    </Popup>
  )
}

// ── Solo poster ────────────────────────────────────────────────────────────

/** The solo player: who, the name's Riot ID, the art. */
export function SoloPlayerPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const { draft } = ctx
  const player = ctx.players[0]
  if (!player) return null
  const opts = draft.cards[player.id] ?? {}
  const account = ctx.hasAccount(player.id)
  const title = t('team.lft.editor.zones.player')
  return (
    <Popup anchor={anchor} title={title} sub={t(account ? 'team.lft.editor.ascendAccount' : 'team.lft.editor.guest')} label={title} onClose={onClose} width={420} footer={<Footer onOk={onClose} />}>
      {ctx.members.length > 1 && (
        <Row label={t('team.lft.editor.player')}>
          <select value={player.id} aria-label={t('team.lft.editor.player')} onChange={(e) => ctx.set({ soloId: e.target.value, soloRole: null })}
            className="h-8 w-full rounded-md border border-hextech-border-dim bg-hextech-black/40 px-2 text-xs text-hextech-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
            {ctx.members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}
          </select>
        </Row>
      )}
      <Row label={t('team.lft.editor.name')}>
        <div className="text-sm text-hextech-text-bright">{player.name} <span className="text-xs text-hextech-text-dim">{t(account ? 'team.lft.editor.ascendName' : 'team.lft.editor.lolName')}</span></div>
        {account && <div className="mt-1"><Toggle label={t('team.lft.editor.riotIdSmall')} checked={opts.riotId !== false} onChange={(riotId) => ctx.update((d) => ({ ...d, cards: { ...d.cards, [player.id]: { ...(d.cards[player.id] ?? {}), riotId } } }))} /></div>}
      </Row>
      <Row label={t('team.lft.editor.art')}>
        <ArtPicker player={player} value={draft.skins[player.id] ?? null} version={ctx.version}
          onChange={(v) => ctx.update((d) => { const skins = { ...d.skins }; if (v) skins[player.id] = v; else delete skins[player.id]; return { ...d, skins } })} />
      </Row>
    </Popup>
  )
}

export function RolePopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const player = ctx.players[0]
  const title = t('team.lft.editor.zones.role')
  return (
    <Popup anchor={anchor} title={title} label={title} onClose={onClose} width={320} footer={<Footer onOk={onClose} />}>
      <RoleButtons label={title} value={player?.role ?? null} onChange={(r) => ctx.set({ soloRole: r })} />
      <p className="text-[11px] text-hextech-text-dim">{t('team.lft.editor.roleHint')}</p>
    </Popup>
  )
}

/** Solo « Rang et stats »: current or peak, the queue, the stats, when Riot was read. */
export function SoloRankPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const { draft } = ctx
  const player = ctx.players[0]
  if (!player) return null
  const setting = draft.design.ranks
  const set = (ranks: LftRankSetting) => ctx.setDesign({ ranks })
  const apex = !!player.rank && APEX_TIERS.has(player.rank.tier)
  const ago = minutesAgo(ctx.readAt(player.id))
  const m = ctx.memberById.get(player.id)
  const title = t('team.lft.editor.zones.rank')
  return (
    <Popup anchor={anchor} title={title} sub={m?.ign ? `${m.ign}${m.tagLine ? `#${m.tagLine}` : ''}` : undefined} label={title} onClose={onClose} width={430}
      footer={(
        <Footer onOk={onClose} left={<span className="text-[11px] text-hextech-text-dim">{ago === null ? t('team.lft.editor.notRead') : ago === 0 ? t('team.lft.editor.readNow') : t('team.lft.editor.readAgo', { count: ago })}</span>}>
          {ctx.reloadRanks && (
            <GhostButton onClick={() => ctx.reloadRanks?.()} disabled={ctx.ranksLoading}>
              <span className="inline-flex items-center gap-1">{ctx.ranksLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}{t('team.lft.editor.reread')}</span>
            </GhostButton>
          )}
        </Footer>
      )}>
      <Row label={t('team.lft.editor.rank')} aside={<Toggle label={t('team.lft.editor.show')} checked={setting.mode !== 'hidden'} onChange={(v) => set({ ...setting, mode: v ? 'current' : 'hidden' })} />}>
        {setting.mode !== 'hidden' && <RankChoice ctx={ctx} memberId={player.id} setting={setting} onSetting={set} queue={draft.design.queue} />}
      </Row>
      <Row label={t('team.lft.editor.queue')}>
        <Seg label={t('team.lft.editor.queue')} value={draft.design.queue} onChange={(queue) => ctx.setDesign({ queue })}
          options={[{ value: 'auto', label: t('team.lft.editor.queueAuto') }, { value: 'solo', label: ctx.posterT('team.lft.poster.queueSolo') }, { value: 'flex', label: ctx.posterT('team.lft.poster.queueFlex') }]} />
      </Row>
      <Row label={t('team.lft.editor.stats')} aside={<Toggle label={t('team.lft.editor.show')} checked={setting.stats} onChange={(stats) => set({ ...setting, stats })} />}>
        <StatsChoice setting={setting} onSetting={set} apex={apex} />
      </Row>
    </Popup>
  )
}

/** Solo: champions shown (0 to 5) and their stats. */
export function MainsPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const d = ctx.draft.design
  const count = d.show.mains ? d.championCount : 0
  const title = t('team.lft.editor.zones.mains')
  return (
    <Popup anchor={anchor} title={title} label={title} onClose={onClose} width={340} footer={<Footer onOk={onClose} />}>
      <Row label={t('team.lft.editor.champions')}>
        <Seg label={title} value={String(count) as '0'} onChange={(v) => { const n = Number(v); ctx.setDesign(n === 0 ? { show: { ...d.show, mains: false } } : { championCount: n, show: { ...d.show, mains: true } }) }}
          options={['0', '1', '2', '3', '4', '5'].map((v) => ({ value: v as '0', label: v }))} />
      </Row>
      <Row label={t('team.lft.editor.stats')}>
        <Toggle label={t('team.lft.design.shows.champStats')} checked={d.show.champStats} onChange={(champStats) => ctx.setDesign({ show: { ...d.show, champStats } })} />
      </Row>
    </Popup>
  )
}

/** Solo: the player's strengths and weaknesses. */
export function TraitsPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const player = ctx.players[0]
  if (!player) return null
  const traits = ctx.draft.traits[player.id] ?? { strengths: [], weaknesses: [] }
  const set = (patch: Partial<typeof traits>) => ctx.update((d) => ({ ...d, traits: { ...d.traits, [player.id]: { ...traits, ...patch } } }))
  const title = t('team.lft.editor.zones.traits')
  return (
    <Popup anchor={anchor} title={title} sub={t('team.lft.editor.freeShort')} label={title} onClose={onClose} width={420} footer={<Footer onOk={onClose} />}>
      <Row label={t('team.lft.poster.strengths')}>
        <FreeTraits label={t('team.lft.poster.strengths')} value={traits.strengths} max={LFT_TRAITS.strengths} lang={ctx.draft.lang} onChange={(strengths) => set({ strengths })} />
      </Row>
      <Row label={t('team.lft.poster.weaknesses')}>
        <FreeTraits label={t('team.lft.poster.weaknesses')} value={traits.weaknesses} max={LFT_TRAITS.weaknesses} lang={ctx.draft.lang} onChange={(weaknesses) => set({ weaknesses })} />
      </Row>
    </Popup>
  )
}

// ── Bar pop-ups ────────────────────────────────────────────────────────────

const SWATCHES = ['#12262A', '#1C140C', '#2A1220', '#121A2E', '#16241A', '#0B0805']

/** Reads a picture from the PC, downscaled (2400 px at most) to a JPEG data URL. */
async function readPicture(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('unreadable picture'))
      i.src = url
    })
    const scale = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** « Style ▾ »: the announcement's background (its filter, light and blur), the cards' background, the frame. */
export function StylePopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const d = ctx.draft.design
  const b = d.backdrop
  const setBackdrop = (patch: Partial<LftBackdrop>) => ctx.setDesign({ backdrop: { ...b, ...patch } })
  const setLook = (patch: Partial<CardLook>) => ctx.setDesign({ look: sanitizeCardLook({ ...d.look, ...patch }) })
  const file = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const kinds: Array<{ id: LftBackdrop['kind']; label: string; style: React.CSSProperties }> = [
    { id: 'cards', label: t('team.lft.editor.bgCards'), style: { background: 'linear-gradient(135deg,#3a2a18,#120d08)' } },
    { id: 'ascend', label: t('team.lft.editor.bgAscend'), style: { backgroundImage: `url("${backdropSrc(b.ascend, true)}")`, backgroundSize: 'cover' } },
    { id: 'image', label: t('team.lft.editor.bgImage'), style: b.image ? { backgroundImage: `url("${b.image.src}")`, backgroundSize: 'cover' } : { background: '#120d08' } },
    { id: 'color', label: t('team.lft.editor.bgColor'), style: { background: b.color } },
  ]
  const slider = (label: string, value: number, min: number, max: number, suffix: string, on: (v: number) => void) => (
    <Row label={label}>
      <div className="flex items-center gap-3 pt-1">
        <Slider value={[value]} min={min} max={max} step={1} onValueChange={([v]) => on(v)} aria-label={label} className="flex-1" />
        <span className="w-12 text-right font-mono text-[11px] text-hextech-text-dim">{value > 0 && min < 0 ? '+' : ''}{value}{suffix}</span>
      </div>
    </Row>
  )
  return (
    <Popup anchor={anchor} below title={t('team.lft.editor.style')} label={t('team.lft.editor.style')} onClose={onClose} width={400}
      footer={(
        <Footer onOk={onClose} left={<GhostButton onClick={() => ctx.setDesign({ backdrop: DEFAULT_DESIGN.backdrop, look: DEFAULT_DESIGN.look, art: DEFAULT_DESIGN.art, show: { ...d.show, frame: true } })}>{t('team.lft.design.reset')}</GhostButton>} />
      )}>
      <section className="space-y-2.5 rounded-md border border-hextech-border-dim p-3">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-hextech-gold-bright">{t('team.lft.editor.posterBackground')} <span className="font-normal normal-case tracking-normal text-hextech-text-dim">{t('team.lft.editor.behindCards')}</span></h4>
        <div role="radiogroup" aria-label={t('team.lft.editor.posterBackground')} className="grid grid-cols-4 gap-1.5">
          {kinds.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={b.kind === k.id} onClick={() => { setBackdrop({ kind: k.id }); if (k.id === 'image' && !b.image) file.current?.click() }}
              className="group flex flex-col items-center gap-1 focus-visible:outline-none">
              <span className={cn('h-9 w-full rounded border-2', b.kind === k.id ? 'border-hextech-gold' : 'border-hextech-border-dim group-hover:border-hextech-border group-focus-visible:border-link')} style={k.style} />
              <span className={cn('text-center text-[10px] leading-tight', b.kind === k.id ? 'text-hextech-gold-bright' : 'text-hextech-text-dim')}>{k.label}</span>
            </button>
          ))}
        </div>
        {b.kind === 'ascend' && (
          // 06/12: Ascend's three pictures, then the shared background catalog (the app palette's own first); its own scroll.
          <BackgroundPicker value={b.ascend} onPick={(bg) => setBackdrop({ ascend: bg.id })} cols="grid-cols-4" dense exclude={['swirl']}
            className="max-h-[15rem] overflow-y-auto pr-1"
            leading={(Object.keys(ASCEND_BACKDROPS) as Array<keyof typeof ASCEND_BACKDROPS>).map((id) => (
              <button key={id} type="button" role="radio" aria-checked={b.ascend === id} onClick={() => setBackdrop({ ascend: id })} title={t(`team.lft.editor.ascendBg.${id}`)}
                className={cn('relative aspect-video overflow-hidden rounded-md border-2 bg-cover bg-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', b.ascend === id ? 'border-brand' : 'border-transparent hover:border-rule-strong')}
                style={{ backgroundImage: `url("${ASCEND_BACKDROPS[id]}")` }}>
                <span className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-left text-[10px] font-medium text-white">{t(`team.lft.editor.ascendBg.${id}`)}</span>
              </button>
            ))} />
        )}
        {b.kind === 'image' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <GhostButton onClick={() => file.current?.click()} disabled={reading}>
                <span className="inline-flex items-center gap-1">{reading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImageUp className="h-3 w-3" />}{t(b.image ? 'team.lft.editor.changePicture' : 'team.lft.editor.choosePicture')}</span>
              </GhostButton>
              {b.image && <span className="text-[11px] text-hextech-text-dim">{t('team.lft.editor.frameHint')}</span>}
            </div>
            {b.image && slider(t('team.lft.editor.zoom'), Math.round(b.image.zoom * 100), 100, 300, ' %', (v) => setBackdrop({ image: { ...b.image!, zoom: v / 100 } }))}
          </div>
        )}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setReading(true)
          try { setBackdrop({ kind: 'image', image: { src: await readPicture(f), zoom: 1, x: 50, y: 50 } }) } catch { /* unreadable: nothing changes */ } finally { setReading(false) }
        }} />
        {b.kind === 'color' && (
          <Row label={t('team.lft.editor.color')}>
            <div className="flex flex-wrap items-center gap-1.5">
              {SWATCHES.map((c) => (
                <button key={c} type="button" aria-pressed={b.color === c} title={c} onClick={() => setBackdrop({ color: c })}
                  className={cn('h-6 w-6 rounded-full border-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', b.color === c ? 'border-white' : 'border-hextech-border-dim')} style={{ background: c }} />
              ))}
              <Input value={b.color} maxLength={7} aria-label={t('team.lft.editor.hex')} className="h-7 w-20 font-mono text-[11px]"
                onChange={(e) => { const v = e.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(v)) setBackdrop({ color: v.toUpperCase() }) }} />
              <input type="color" value={b.color.toLowerCase()} aria-label={t('team.lft.editor.otherColor')} onChange={(e) => setBackdrop({ color: e.target.value.toUpperCase() })} className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0" />
            </div>
          </Row>
        )}
        <Row label={t('team.lft.design.filter')}>
          <div className="flex items-center gap-2 pt-1">
            <input type="color" value={d.look.tintColor.toLowerCase()} aria-label={t('team.cardLook.filterColor')} onChange={(e) => setLook({ tintColor: e.target.value, tintStrength: d.look.tintStrength || 40 })} className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" />
            <Slider value={[d.look.tintStrength]} min={0} max={100} step={1} onValueChange={([v]) => setLook({ tintStrength: v })} aria-label={t('team.lft.design.filter')} className="flex-1" />
            <span className="w-12 text-right font-mono text-[11px] text-hextech-text-dim">{d.look.tintStrength} %</span>
          </div>
        </Row>
        {slider(t('team.cardLook.light'), d.look.light, -CARD_LOOK_LIMITS.light, CARD_LOOK_LIMITS.light, '', (light) => setLook({ light }))}
        {slider(t('team.cardLook.blur'), d.look.blur, 0, CARD_LOOK_LIMITS.blur, ' px', (blur) => setLook({ blur }))}
        <p className="text-[11px] leading-relaxed text-hextech-text-dim">{t('team.lft.editor.filtersHint')}</p>
      </section>
      <section className="space-y-2 rounded-md border border-hextech-border-dim p-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-hextech-gold-bright">{t('team.lft.editor.cardsBackground')}</h4>
          <span className="text-[10px] text-hextech-text-dim">{t('team.lft.editor.perCard')}</span>
        </div>
        <Seg label={t('team.lft.editor.cardsBackground')} value={d.art} onChange={(art) => ctx.setDesign({ art })}
          options={[{ value: 'splash', label: t('team.lft.editor.championArt') }, { value: 'pattern', label: t('team.lft.design.pattern') }]} />
        <div role="radiogroup" aria-label={t('team.lft.design.pattern')} className="grid grid-cols-10 gap-1">
          {CARD_BACKGROUNDS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={d.look.background === id} title={t(`team.cardLook.patterns.${id}`)} onClick={() => setLook({ background: id })}
              className={cn('rounded border-2 p-px focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', d.look.background === id ? 'border-hextech-gold' : 'border-transparent hover:border-hextech-border')}>
              <CardPatternThumb id={id} look={{ ...d.look, blur: 0, tintStrength: 0, light: 0 }} className="aspect-square w-full" />
            </button>
          ))}
        </div>
      </section>
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-hextech-text-dim">{t('team.lft.editor.frameLabel')} <span className="font-sans normal-case tracking-normal">{t('team.lft.editor.frameSub')}</span></span>
        <Switch checked={d.show.frame} onCheckedChange={(frame) => ctx.setDesign({ show: { ...d.show, frame } })} aria-label={t('team.lft.editor.frameLabel')} />
      </div>
    </Popup>
  )
}

/** « Rangs ▾ »: what every card shows of the rank, unless set apart. */
export function RanksPopup({ anchor, ctx, onClose }: { anchor: Box; ctx: EditorCtx; onClose: () => void }) {
  const { t } = useTranslation()
  const setting = ctx.draft.design.ranks
  const set = (ranks: LftRankSetting) => ctx.setDesign({ ranks })
  const apart = ctx.players.filter((p) => ctx.draft.cards[p.id]?.rank)
  const apex = ctx.players.some((p) => p.rank && APEX_TIERS.has(p.rank.tier))
  return (
    <Popup anchor={anchor} below title={t('team.lft.editor.ranksTitle')} sub={t('team.lft.editor.forAll')} label={t('team.lft.editor.ranksTitle')} onClose={onClose} width={340}
      footer={(
        <Footer onOk={onClose} left={apart.length > 0 ? <GhostButton onClick={() => ctx.update((d) => ({ ...d, cards: Object.fromEntries(Object.entries(d.cards).map(([id, c]) => [id, { ...c, rank: undefined }])) }))}>{t('team.lft.editor.applyAll')}</GhostButton> : undefined} />
      )}>
      <Row label={t('team.lft.editor.rank')}>
        <Seg label={t('team.lft.editor.rank')} value={setting.mode} onChange={(mode) => set({ ...setting, mode })}
          options={[{ value: 'current', label: t('team.lft.editor.rankCurrent') }, { value: 'peak', label: t('team.lft.editor.rankPeak') }, { value: 'hidden', label: t('team.lft.editor.hidden') }]} />
      </Row>
      <Row label={t('team.lft.editor.stats')} aside={<Toggle label={t('team.lft.editor.show')} checked={setting.stats} onChange={(stats) => set({ ...setting, stats })} />}>
        <StatsChoice setting={setting} onSetting={set} apex={false} />
      </Row>
      {apex && <p className="text-[11px] leading-relaxed text-hextech-text-dim">{t('team.lft.editor.lpInRankHint')}</p>}
      {setting.mode === 'peak' && <p className="text-[11px] leading-relaxed text-hextech-text-dim">{t('team.lft.editor.peakFallback')}</p>}
      {apart.length > 0 && (
        <p className="text-[11px] leading-relaxed text-hextech-text-dim">
          {t('team.lft.editor.apart', { n: apart.length, total: ctx.players.length, names: apart.map((p) => p.name).join(', ') })}
        </p>
      )}
    </Popup>
  )
}
