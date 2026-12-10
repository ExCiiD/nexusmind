/**
 * Looking-for-team announcement editor (Espace d'équipe, « Je cherche une
 * équipe »). Lot 22 (DECISIONS 03/12, DIRECTION « Lot 22 », maquettes
 * v2/48-lft-*): no form any more. The editor fills the window and the
 * picture is as large as it can be; a click on a part of it opens a pop-up
 * beside that part. The bar above (a rail on the left beyond 1600 px) holds
 * the format, colour, background, ranks and language. Copy or save the PNG:
 * the main process renders the same markup at full size (exportPoster).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AlertTriangle, Copy, Download, Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { useToast } from '@/hooks/useToast'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useWeeklyAwards } from '@/hooks/useWeeklyAwards'
import type { Team, TeamMember } from '@/lib/ipc'
import {
  asLftRole, cleanLine, commonRegion, joinLobby, LFT_FORMATS, LFT_LIMITS, LFT_ROLES, wantedRoles, type LftMode, type LftRole,
} from '@/lib/lftCore'
import { cardRankSetting, pickShownRank, type Box } from '@/lib/lftEditorCore'
import { sanitizeCardLook, type CardLook } from '@/lib/cardLookCore'
import { awardFrameOf, type AwardFrameId } from '@/lib/cardAwardCore'
import type { MemberRankResult, PlayerPeaks } from '@/lib/rankCore'
import { groupKey } from '@/lib/groupQueries'
import { rosterEntryOf } from '@/lib/laneSlotsCore'
import type { RosterEntry } from '@/lib/trials'
import { skinLocale } from '@/lib/cardChampionView'
import type { CardSkin } from '@/lib/collab'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/store/useUserStore'
import { useCardLook } from '@/components/team/cardBackgrounds'
import { LftPoster } from './LftPoster'
import { accentOf, LFT_ACCENTS } from './theme'
import { exportPoster } from './exportPoster'
import { playerView, useChampionNames, useLookSources, useMemberRanks } from './useLftData'
import { hostedCutouts } from './LftCardPicker'
import { fundamentalLabel } from './fundamentals'
import { DEFAULT_DESIGN, loadDraft, saveDraft, type Draft, type PosterLang } from './lftDraft'
import { PosterStage, Seg, useWindowWidth, type ZoneRect } from './LftEditor'
import {
  CardPopup, KickerPopup, MainsPopup, ProfilePopup, RanksPopup, RegionPopup, RolePopup, SeatPopup, SoloPlayerPopup, SoloRankPopup, StylePopup, TagsPopup, TextPopup, TraitsPopup,
  type EditorCtx,
} from './LftPopups'
import type { LftCardFrame, LftContent, LftDesign, LftPlayerView } from './types'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'

const roleRank = (m: TeamMember) => {
  const r = asLftRole(m.role)
  return r ? LFT_ROLES.indexOf(r) : LFT_ROLES.length
}

interface LftDialogProps {
  team: Team
  open: boolean
  onOpenChange: (open: boolean) => void
  /** § 18.2, a player without a group (lftMySolo): their rank, read by the main process — no roster ranks request. */
  soloRank?: MemberRankResult
  /** Pre-fills « Looking for » (the player's role). */
  lookingFor?: string
}

/** Where a pop-up is open: a zone of the picture, or one of the bar's buttons. */
interface OpenPopup { id: string; anchor: Box }

export function LftDialog({ team, open, onOpenChange, soloRank, lookingFor }: LftDialogProps) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const version = useDdragonVersion()
  const nameOf = useChampionNames()
  const looks = useLookSources(open)
  const fetchedRanks = useMemberRanks(team.id, open && !soloRank)
  const soloId = team.members?.[0]?.id
  const ranks = soloRank && soloId ? { ...fetchedRanks, results: { [soloId]: soloRank }, loading: false, available: false } : fetchedRanks
  const [cardLook] = useCardLook()
  const awards = useWeeklyAwards(open && team.id !== 'solo' ? team.id : null)
  const winWidth = useWindowWidth()
  const rail = winWidth > 1600
  const compact = winWidth < 1200

  const members = useMemo(
    () => [...(team.members ?? [])].sort((a, b) => roleRank(a) - roleRank(b) || a.displayName.localeCompare(b.displayName)),
    [team.members],
  )
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])
  // 03/12: a member with an Ascend account shows their Ascend name (the group roster's display name); a guest keeps
  // their LoL game name. The solo poster built from my own games (NoTeamPage, member "me") shows mine.
  const groupId = open ? team.groupId ?? null : null
  const roster = useCachedResource<RosterEntry[]>(groupId ? groupKey(groupId, 'roster-all') : null, () => (window.api.groupRosterList ?? window.api.rosterList)(groupId!))
  const myName = useUserStore((s) => s.user?.displayName ?? null)
  const ascendNameOf = useCallback((m: TeamMember): string | null => {
    if (m.id === 'me') return myName
    const e = roster.data ? rosterEntryOf(m, roster.data) : null
    return e?.kind === 'member' ? e.displayName : null
  }, [myName, roster.data])

  const [draft, setDraft] = useState<Draft>(() => {
    const lang: PosterLang = i18n.language?.startsWith('fr') ? 'fr' : 'en'
    const fallback: Draft = {
      mode: 'solo', format: 'banner', accent: 'gold', lang, soloId: members[0]?.id ?? null, soloRole: null, seats: {}, unwanted: [], skins: {}, traits: {},
      profile: { strengths: [], required: [] }, cards: {}, seatInfo: {}, design: DEFAULT_DESIGN,
      lookingFor: lookingFor ?? '', languages: lang === 'fr' ? 'Français' : 'English', discord: '', tags: [], message: '',
    }
    const d = loadDraft(team.id, fallback)
    // Players that left the roster since.
    const seats = Object.fromEntries(Object.entries(d.seats).filter(([id]) => memberById.has(id)))
    return { ...d, soloId: d.soloId && memberById.has(d.soloId) ? d.soloId : fallback.soloId, seats }
  })
  useEffect(() => saveDraft(team.id, draft), [team.id, draft])
  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), [])
  const setDesign = useCallback((patch: Partial<LftDesign>) => setDraft((d) => ({ ...d, design: { ...d.design, ...patch } })), [])
  // 21/11 (spec § 22): the hosted cut-outs of the art champions, so the poster draws them over the card background.
  const [cutouts, setCutouts] = useState<Record<string, CardSkin[]>>({})

  const posterT = useMemo(() => i18n.getFixedT(draft.lang), [i18n, draft.lang])
  const accent = accentOf(draft.accent)

  // Lot 22: the season's peak of each player, from this PC's rank readings.
  const [peaks, setPeaks] = useState<Record<string, PlayerPeaks>>({})
  const [peakTick, setPeakTick] = useState(0)
  const puuids = members.map((m) => m.puuid).filter((p): p is string => !!p).slice(0, 20).join(',')
  useEffect(() => {
    if (!open || !puuids || !window.api.lftPeakRanks) return
    let alive = true
    window.api.lftPeakRanks?.(puuids.split(','))?.then((r) => { if (alive) setPeaks(r ?? {}) }).catch(() => { /* no peak: Peak stays greyed */ })
    return () => { alive = false }
  }, [open, puuids, peakTick])
  const peaksOf = useCallback((id: string) => {
    const pu = memberById.get(id)?.puuid
    return pu ? peaks[pu] ?? null : null
  }, [memberById, peaks])
  const awardFrame = useCallback((id: string): AwardFrameId | null => awardFrameOf((awards?.holders ?? []).filter((h) => h.memberId === id).map((h) => h.kind)), [awards])
  const lobbyFrame = useCallback((id: string): LftCardFrame => awardFrame(id) ?? cardLook.defaultFrame, [awardFrame, cardLook.defaultFrame])
  const hasAccount = useCallback((id: string) => { const m = memberById.get(id); return !!m && !!ascendNameOf(m) }, [memberById, ascendNameOf])

  const basePlayers: LftPlayerView[] = useMemo(() => {
    const ctx = (m: TeamMember) => ({ rank: ranks.results[m.id], ranksLoading: ranks.loading, looks, nameOf, skin: draft.skins[m.id], traits: draft.traits[m.id], lang: draft.lang, ascendName: ascendNameOf(m) })
    if (draft.mode === 'solo') {
      const m = draft.soloId ? memberById.get(draft.soloId) : undefined
      return m ? [playerView(m, draft.soloRole ?? asLftRole(m.role) ?? 'MID', ctx(m))] : []
    }
    return Object.entries(draft.seats)
      .map(([id, seat]) => {
        const m = memberById.get(id)
        return m ? playerView(m, seat, ctx(m)) : null
      })
      .filter((p): p is LftPlayerView => !!p)
      .sort((a, b) => LFT_ROLES.indexOf(a.role) - LFT_ROLES.indexOf(b.role))
  }, [draft.mode, draft.soloId, draft.soloRole, draft.seats, draft.skins, draft.traits, draft.lang, memberById, ranks.results, ranks.loading, looks, nameOf, ascendNameOf])
  const artKeys = basePlayers.map((p) => p.artKey).filter((k): k is string => !!k).join(',')
  useEffect(() => {
    let alive = true
    const locale = skinLocale(i18n.language)
    for (const key of artKeys ? artKeys.split(',') : []) {
      if (cutouts[key]) continue
      void hostedCutouts(key, locale).then((list) => { if (alive) setCutouts((c) => ({ ...c, [key]: list })) })
    }
    return () => { alive = false }
  }, [artKeys, i18n.language]) // eslint-disable-line react-hooks/exhaustive-deps -- once per champion

  // Lot 22: each card's own choices (rank, Riot ID, liseré, background, champions) over the common ones.
  const players: LftPlayerView[] = useMemo(() => basePlayers.map((p) => {
    const opts = draft.cards[p.id] ?? {}
    // 05/12: a card's own rank mode, the common stats line (cardRankSetting).
    const setting = draft.mode === 'multi' ? cardRankSetting(opts.rank, draft.design.ranks) : draft.design.ranks
    const r = ranks.results[p.id]
    const shown = pickShownRank(r?.status === 'ok' ? r.ranks : null, peaksOf(p.id), setting, draft.mode === 'solo' ? draft.design.queue : 'auto')
    return {
      ...p,
      artCutoutUrl: p.artKey ? cutouts[p.artKey]?.find((s) => s.num === p.skin)?.url ?? null : null,
      rank: shown.rank,
      peak: shown.peak,
      rankSetting: setting,
      riotLine: opts.riotId === false && hasAccount(p.id) ? null : p.riotLine,
      frame: opts.frame === 'none' ? null : opts.frame ?? lobbyFrame(p.id),
      cardArt: opts.art ?? draft.design.art,
      championCount: opts.champions ?? 3,
    }
  }), [basePlayers, cutouts, draft.cards, draft.mode, draft.design.ranks, draft.design.queue, draft.design.art, ranks.results, peaksOf, hasAccount, lobbyFrame])

  const wanted = draft.mode === 'multi' ? wantedRoles(draft.seats, draft.unwanted) : []
  const content: LftContent = {
    lookingFor: cleanLine(draft.lookingFor, LFT_LIMITS.lookingFor),
    languages: cleanLine(draft.languages, LFT_LIMITS.languages),
    discord: cleanLine(draft.discord, LFT_LIMITS.discord),
    tags: draft.tags,
    message: cleanLine(draft.message, LFT_LIMITS.message),
  }
  const region = commonRegion(players.map((p) => p.region))
  const profile = draft.mode === 'multi'
    ? { strengths: draft.profile.strengths.map((f) => fundamentalLabel(f, draft.lang)), required: draft.profile.required.map((f) => fundamentalLabel(f, draft.lang)) }
    : { strengths: [], required: [] }
  const { width, height } = LFT_FORMATS[draft.format]

  const setMode = (mode: LftMode) => setDraft((d) => {
    if (mode === d.mode) return d
    // The solo player starts the multi search, and the other way round.
    if (mode === 'multi' && Object.keys(d.seats).length === 0 && d.soloId) {
      const m = memberById.get(d.soloId)
      return { ...d, mode, seats: m ? joinLobby({}, m) : {} }
    }
    if (mode === 'solo' && !d.soloId) return { ...d, mode, soloId: Object.keys(d.seats)[0] ?? members[0]?.id ?? null }
    return { ...d, mode }
  })

  const posterBox = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'save' | 'copy' | null>(null)
  const runExport = async (action: 'save' | 'copy') => {
    const node = posterBox.current?.querySelector<HTMLElement>('[data-lft-poster]')
    if (!node || players.length === 0) return
    setBusy(action)
    try {
      const res = await exportPoster(node, { format: draft.format, names: players.map((p) => p.name), action })
      if (action === 'copy') toast({ title: t('team.lft.copied'), description: t('team.lft.copiedDesc') })
      else if (res.filePath) toast({ title: t('team.lft.saved'), description: t('team.lft.savedDesc', { path: res.filePath }) })
      else toast({ title: t('team.lft.copied'), description: t('team.lft.saveCancelled') })
    } catch (err) {
      toast({ title: t('team.lft.exportFailed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }
  const canExport = players.length > 0 && !!window.api.lftExportPng
  const notices = noticesFor(players, ranks, t)

  // ── Zones and pop-ups ────────────────────────────────────────────────────
  const [zones, setZones] = useState<ZoneRect[]>([])
  const [popup, setPopup] = useState<OpenPopup | null>(null)
  const closePopup = useCallback(() => setPopup(null), [])
  const openZone = useCallback((id: string, anchor: Box) => setPopup({ id, anchor }), [])
  const openFromList = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-zone="${CSS.escape(id)}"]`)
    const r = el?.getBoundingClientRect()
    setPopup({ id, anchor: r ? { x: r.left, y: r.top, w: r.width, h: r.height } : { x: window.innerWidth / 2 - 100, y: window.innerHeight / 3, w: 200, h: 40 } })
  }
  const openBar = (id: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setPopup((p) => (p?.id === id ? null : { id, anchor: { x: r.left, y: r.top, w: r.width, h: r.height } }))
  }
  const roleName = (r: LftRole) => t(`team.roster.roles.${r}`)
  const labelOf = useCallback((id: string): string => {
    if (id.startsWith('card:')) return players.find((p) => p.id === id.slice(5))?.name ?? t('team.lft.editor.zones.card')
    if (id.startsWith('seat:')) return t('team.lft.editor.zones.seat', { role: t(`team.roster.roles.${id.slice(5)}`) })
    return t(`team.lft.editor.zones.${id}`)
  }, [players, t])
  const stageVersion = useMemo(() => ({}), [draft, players, region]) // eslint-disable-line react-hooks/exhaustive-deps -- a new object whenever the picture may move

  const ctx: EditorCtx = {
    draft,
    set,
    update: setDraft,
    setDesign,
    members,
    memberById,
    players,
    ranksOf: (id) => { const r = ranks.results[id]; return r?.status === 'ok' ? r.ranks : null },
    peaksOf,
    readAt: (id) => { const r = ranks.results[id]; return r?.status === 'ok' ? r.fetchedAt : null },
    ranksLoading: ranks.loading,
    reloadRanks: ranks.available ? () => { void ranks.reload(); setPeakTick((n) => n + 1) } : null,
    hasAccount,
    awardFrame,
    lobbyFrame,
    version,
    posterT: posterT as EditorCtx['posterT'],
    wanted,
  }

  const framingImage = popup?.id === 'bar:style' && draft.design.backdrop.kind === 'image' && draft.design.backdrop.image
  const framing = framingImage ? {
    onMove: (dx: number, dy: number, w: number, h: number) => setDraft((d) => {
      const img = d.design.backdrop.image
      if (!img) return d
      const clamp = (v: number) => Math.min(100, Math.max(0, v))
      return { ...d, design: { ...d.design, backdrop: { ...d.design.backdrop, image: { ...img, x: clamp(img.x - (dx / w) * 100 / img.zoom), y: clamp(img.y - (dy / h) * 100 / img.zoom) } } } }
    }),
    onZoom: (delta: number) => setDraft((d) => {
      const img = d.design.backdrop.image
      if (!img) return d
      return { ...d, design: { ...d.design, backdrop: { ...d.design.backdrop, image: { ...img, zoom: Math.min(3, Math.max(1, +(img.zoom + delta).toFixed(2))) } } } }
    }),
  } : null

  const renderPopup = () => {
    if (!popup) return null
    const { id, anchor } = popup
    const p = { anchor, ctx, onClose: closePopup }
    const text = (title: string, value: string, max: number, onChange: (v: string) => void, opts: { placeholder?: string; multiline?: boolean } = {}) => (
      <TextPopup anchor={anchor} title={title} value={value} max={max} onChange={onChange} onClose={closePopup} {...opts} />
    )
    switch (id) {
      case 'bar:style': return <StylePopup {...p} />
      case 'bar:ranks': return <RanksPopup {...p} />
      case 'kicker': return <KickerPopup {...p} setMode={setMode} />
      case 'title': return text(labelOf(id), draft.design.title, LFT_LIMITS.lookingFor, (title) => setDesign({ title }), { placeholder: wanted.length ? posterT('team.lft.poster.multiTitle', { count: wanted.length }) : posterT('team.lft.poster.multiTitleNone') })
      case 'region': return <RegionPopup {...p} region={commonRegion(players.map((x) => x.region))} />
      case 'lookingFor': return text(labelOf(id), draft.lookingFor, LFT_LIMITS.lookingFor, (lookingFor) => set({ lookingFor }), { placeholder: posterT('team.lft.placeholders.lookingFor') })
      case 'languages': return text(labelOf(id), draft.languages, LFT_LIMITS.languages, (languages) => set({ languages }), { placeholder: posterT('team.lft.placeholders.languages') })
      case 'discord': return text(labelOf(id), draft.discord, LFT_LIMITS.discord, (discord) => set({ discord }), { placeholder: t('team.lft.placeholders.discord') })
      case 'message': return text(labelOf(id), draft.message, LFT_LIMITS.message, (message) => set({ message }), { placeholder: posterT('team.lft.placeholders.message'), multiline: true })
      case 'tags': return <TagsPopup {...p} />
      case 'wanted': return <ProfilePopup {...p} which="strengths" />
      case 'required': return <ProfilePopup {...p} which="required" />
      case 'player': return <SoloPlayerPopup {...p} />
      case 'role': return <RolePopup {...p} />
      case 'rank': return <SoloRankPopup {...p} />
      case 'mains': return <MainsPopup {...p} />
      case 'traits': return <TraitsPopup {...p} />
      default:
        if (id.startsWith('card:')) return <CardPopup {...p} memberId={id.slice(5)} />
        if (id.startsWith('seat:')) {
          const role = asLftRole(id.slice(5))
          return role ? <SeatPopup {...p} role={role} /> : null
        }
        return null
    }
  }

  // The zones in the rail's list, in reading order, with what each one holds.
  const zoneList = useMemo(() => {
    const value = (id: string): string => {
      switch (id) {
        case 'kicker': return draft.design.kicker || t(draft.mode === 'multi' ? 'team.lft.mode.multi' : 'team.lft.mode.solo')
        case 'title': return draft.design.title || t('team.lft.editor.auto')
        case 'region': return draft.design.show.region ? region ?? '—' : t('team.lft.editor.hidden')
        case 'lookingFor': return content.lookingFor || '—'
        case 'languages': return content.languages || '—'
        case 'wanted': return String(draft.profile.strengths.length)
        case 'required': return String(draft.profile.required.length)
        case 'tags': return String(content.tags.length)
        case 'message': return `${content.message.length} / ${LFT_LIMITS.message}`
        case 'discord': return content.discord || '—'
        case 'player': return players[0]?.name ?? '—'
        case 'role': return players[0] ? roleName(players[0].role) : '—'
        case 'rank': return t(`team.lft.editor.rankMode.${draft.design.ranks.mode}`)
        case 'mains': return String(draft.design.show.mains ? draft.design.championCount : 0)
        case 'traits': return String((players[0]?.strengths.length ?? 0) + (players[0]?.weaknesses.length ?? 0))
        default: return ''
      }
    }
    const ids = draft.mode === 'multi'
      ? ['kicker', 'title', 'region', 'lookingFor', 'languages', 'wanted', 'required', ...LFT_ROLES.filter((r) => !Object.values(draft.seats).includes(r)).map((r) => `seat:${r}`), ...players.map((x) => `card:${x.id}`), 'tags', 'message', 'discord']
      : ['kicker', 'region', 'lookingFor', 'languages', 'role', 'player', 'rank', 'traits', 'mains', 'tags', 'message', 'discord']
    return ids.map((id) => ({ id, label: labelOf(id), value: id.startsWith('seat:') ? t(wanted.includes(id.slice(5) as LftRole) ? 'team.lft.editor.searched' : 'team.lft.editor.notSearched') : id.startsWith('card:') ? '' : value(id) }))
  }, [draft, players, region, content.lookingFor, content.languages, content.tags.length, content.message.length, content.discord, wanted, labelOf, t]) // eslint-disable-line react-hooks/exhaustive-deps

  const bar = (
    <EditorBar
      draft={draft}
      set={set}
      setDesign={setDesign}
      compact={compact && !rail}
      rail={rail}
      openBar={openBar}
      popupId={popup?.id ?? null}
      reload={ranks.available ? () => { void ranks.reload(); setPeakTick((n) => n + 1) } : null}
      reloading={ranks.loading}
      cancelReload={'cancel' in ranks ? ranks.cancel : undefined}
    />
  )

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#0e0a06] text-hextech-text outline-none"
          onEscapeKeyDown={(e) => { if (popup) e.preventDefault() }}
          onOpenAutoFocus={(e) => e.preventDefault()}
          data-lft-editor=""
        >
          <header className="flex h-14 shrink-0 items-center gap-4 px-5">
            <DialogPrimitive.Title className="font-display text-2xl font-bold uppercase tracking-wide text-hextech-text-bright">{t('team.lft.editor.title')}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="hidden truncate text-xs text-hextech-text-dim md:block">{t('team.lft.editor.subtitle')}</DialogPrimitive.Description>
            <div className="ml-auto flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void runExport('copy')} disabled={!canExport || busy !== null}>
                {busy === 'copy' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Copy className="mr-1.5 h-4 w-4" />}
                {t('team.lft.copy')}
              </Button>
              <Button size="sm" onClick={() => void runExport('save')} disabled={!canExport || busy !== null}>
                {busy === 'save' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}
                {t('team.lft.save')}
              </Button>
              <DialogPrimitive.Close className="ml-1 rounded p-1.5 text-hextech-text-dim hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" aria-label={t('common.close')}>
                <X className="h-5 w-5" />
              </DialogPrimitive.Close>
            </div>
          </header>

          {members.length === 0 ? (
            <p className="flex flex-1 items-center justify-center px-6 text-sm text-hextech-text-dim">{t('team.lft.noPlayers')}</p>
          ) : (
            <div className="flex min-h-0 flex-1 gap-4 px-5">
              {rail && (
                <aside className="flex w-[236px] shrink-0 flex-col gap-3 rounded-lg border border-hextech-border-dim bg-hextech-black/30 p-3" aria-label={t('team.lft.editor.styleBar')}>
                  {bar}
                  <div className="flex min-h-0 flex-1 flex-col border-t border-hextech-border-dim pt-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-hextech-gold-bright">{t('team.lft.editor.zonesTitle')}</div>
                    <div className="mb-1.5 text-[11px] text-hextech-text-dim">{t('team.lft.editor.zonesKeyboard')}</div>
                    <ul className="flex min-h-0 flex-col justify-start gap-0.5 2xl:gap-1.5">
                      {zoneList.map((z) => (
                        <li key={z.id}>
                          <button type="button" data-lft-keep-popup="" onClick={() => openFromList(z.id)}
                            className={cn('flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-white/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', popup?.id === z.id ? 'bg-hextech-gold/10 text-hextech-gold-bright' : 'text-hextech-text')}>
                            <span className="truncate">{z.label}</span>
                            <span className="max-w-[45%] truncate text-[11px] text-hextech-text-dim">{z.value}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                </aside>
              )}
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
                {!rail && bar}
                <PosterStage
                  width={width}
                  height={height}
                  posterRef={posterBox}
                  version={stageVersion}
                  zones={zones}
                  setZones={setZones}
                  selected={popup && !popup.id.startsWith('bar:') ? popup.id : null}
                  labelOf={labelOf}
                  onPick={openZone}
                  framing={framing}
                >
                  <LftPoster
                    mode={draft.mode}
                    format={draft.format}
                    players={players}
                    wanted={wanted}
                    profile={profile}
                    design={{ ...draft.design, kicker: cleanLine(draft.design.kicker, LFT_LIMITS.lookingFor), title: cleanLine(draft.design.title, LFT_LIMITS.lookingFor) }}
                    seatInfo={draft.seatInfo}
                    region={region}
                    content={content}
                    accent={accent}
                    version={version}
                    t={posterT}
                    editor
                  />
                </PosterStage>
              </div>
            </div>
          )}

          <footer className="flex h-9 shrink-0 items-center gap-4 px-5 text-[11px] text-hextech-text-dim">
            {notices[0] ? (
              <span className={cn('flex min-w-0 items-center gap-1.5 truncate', notices[0].tone === 'warn' && 'text-amber-200/90')}>
                {notices[0].tone === 'busy' ? <Loader2 className="h-3 w-3 shrink-0 animate-spin" /> : <AlertTriangle className="h-3 w-3 shrink-0" />}
                <span className="truncate">{notices[0].text}</span>
              </span>
            ) : (
              <span className="truncate">{framing ? t('team.lft.editor.framingHelp') : t('team.lft.editor.help')}</span>
            )}
            <span className="ml-auto shrink-0">{t('team.lft.editor.notPublished', { width, height })}</span>
          </footer>
          {renderPopup()}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

// ── The bar (a rail beyond 1600 px) ────────────────────────────────────────

function EditorBar({ draft, set, setDesign, compact, rail, openBar, popupId, reload, reloading, cancelReload }: {
  draft: Draft
  set: (patch: Partial<Draft>) => void
  setDesign: (patch: Partial<LftDesign>) => void
  compact: boolean
  rail: boolean
  openBar: (id: string, el: HTMLElement) => void
  popupId: string | null
  reload: (() => void) | null
  reloading: boolean
  /** 10/12: stops a running ranks refresh. */
  cancelReload?: () => void
}) {
  const { t } = useTranslation()
  const d = draft.design
  const setLook = (patch: Partial<CardLook>) => setDesign({ look: sanitizeCardLook({ ...d.look, ...patch }) })
  const rs = d.ranks
  const statsShort = rs.stats ? [rs.lp && 'LP', rs.winRate && 'WR', rs.games && t('team.lft.editor.gamesShort')].filter(Boolean).join(', ') : t('team.lft.editor.noStats')
  const label = 'text-[11px] text-hextech-text-dim'
  const trigger = (id: string, children: React.ReactNode) => (
    <button type="button" data-lft-bar-trigger="" aria-expanded={popupId === id} onClick={(e) => openBar(id, e.currentTarget)}
      className={cn('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link',
        popupId === id ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text-bright hover:border-hextech-border', rail && 'w-full justify-between')}>
      {children}
    </button>
  )
  const mini = (name: string, value: number, min: number, max: number, on: (v: number) => void) => (
    <label className={cn('flex items-center gap-2', label, rail && 'justify-between')}>
      {name}
      <Slider value={[value]} min={min} max={max} step={1} onValueChange={([v]) => on(v)} aria-label={name} className={rail ? 'w-28' : 'w-12 2xl:w-16'} />
    </label>
  )
  const items = (
    <>
      <div className={cn('flex items-center gap-2', rail && 'justify-between')}>
        <span className={label}>{t('team.lft.editor.format')}</span>
        <Seg label={t('team.lft.editor.format')} value={draft.format} onChange={(format) => set({ format })} options={[{ value: 'banner', label: '16:9' }, { value: 'card', label: '2:1' }]} />
      </div>
      <div className={cn('flex items-center gap-2', rail && 'justify-between')}>
        {!compact && <span className={label}>{t('team.lft.accent')}</span>}
        <div className="flex gap-1.5">
          {LFT_ACCENTS.map((a) => (
            <button key={a.id} type="button" aria-pressed={draft.accent === a.id} aria-label={t(`team.lft.accents.${a.id}`)} title={t(`team.lft.accents.${a.id}`)} onClick={() => set({ accent: a.id })}
              className={cn('h-5 w-5 rounded-full border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', draft.accent === a.id ? 'border-white' : 'border-transparent')}
              style={{ background: `linear-gradient(135deg, ${a.soft}, ${a.main} 55%, ${a.deep})` }} />
          ))}
        </div>
      </div>
      {!compact && (
        <div className={cn('flex items-center gap-2', rail && 'justify-between')}>
          <span className={label}>{t('team.lft.editor.background')}</span>
          {trigger('bar:style', <>{t(`team.lft.editor.bgKind.${d.backdrop.kind}`)} ▾</>)}
        </div>
      )}
      {!compact && mini(t('team.lft.editor.filterShort'), d.look.tintStrength, 0, 100, (tintStrength) => setLook({ tintStrength }))}
      {!compact && mini(t('team.lft.editor.lightShort'), d.look.light, -100, 100, (light) => setLook({ light }))}
      {!compact && mini(t('team.lft.editor.blurShort'), d.look.blur, 0, 12, (blur) => setLook({ blur }))}
      {trigger('bar:style', <><Sparkles className="h-3.5 w-3.5" />{t(compact ? 'team.lft.editor.styleShort' : 'team.lft.editor.styleLong')} ▾</>)}
      {trigger('bar:ranks', <>{t('team.lft.editor.ranksLabel')} <span className="text-hextech-gold-bright">{t(`team.lft.editor.rankModePlural.${rs.mode}`)}</span>{!compact && <span className="font-normal text-hextech-text-dim">· {statsShort}</span>} ▾</>)}
      <div className={cn('flex items-center gap-2', rail ? 'justify-between' : 'ml-auto')}>
        {rail && <span className={label}>{t('team.lft.editor.imageLang')}</span>}
        <Seg label={t('team.lft.language')} value={draft.lang} onChange={(lang) => set({ lang })} options={[{ value: 'fr', label: 'FR' }, { value: 'en', label: 'EN' }]} />
      </div>
      {!compact && reload && (
        <button type="button" onClick={reload} disabled={reloading} title={t('team.lft.ranks.refresh')} aria-label={t('team.lft.ranks.refresh')} className={cn('inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-hextech-border-dim px-2.5 text-xs text-hextech-text hover:border-hextech-border focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:opacity-50', rail && 'w-fit')}>
          {reloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          <span className={cn(!rail && 'hidden 2xl:inline')}>{t('team.lft.ranks.refresh')}</span>
        </button>
      )}
      {!compact && reload && cancelReload && <CancelLoadButton busy={reloading} onCancel={cancelReload} className="h-8" />}
    </>
  )
  if (rail) return <div className="flex flex-col gap-2.5">{items}</div>
  return (
    <div role="toolbar" aria-label={t('team.lft.editor.styleBar')} className="flex shrink-0 flex-nowrap items-center gap-x-3 rounded-lg border border-hextech-border-dim bg-hextech-black/30 px-3 py-2">
      {items}
    </div>
  )
}

interface Notice { key: string; text: string; tone: 'busy' | 'warn' | 'info' }

/** What may be missing from the announcement, and why. */
function noticesFor(
  players: LftPlayerView[],
  ranks: { results: Record<string, MemberRankResult>; loading: boolean; failure: string | null },
  t: ReturnType<typeof useTranslation>['t'],
): Notice[] {
  const out: Notice[] = []
  if (ranks.loading) out.push({ key: 'loading', text: t('team.lft.ranks.loading'), tone: 'busy' })
  if (ranks.failure) out.push({ key: 'failure', text: t('team.lft.ranks.failed', { message: ranks.failure }), tone: 'warn' })
  let account = false
  for (const p of players) {
    const r = ranks.results[p.id]
    if (r?.status === 'no-riot-id') out.push({ key: `id-${p.id}`, text: t('team.lft.ranks.noRiotId', { name: p.name }), tone: 'warn' })
    if (r?.status === 'error') {
      if (r.code === 'login' || r.code === 'not-configured') {
        if (!account) out.push({ key: 'account', text: t(r.code === 'login' ? 'team.lft.ranks.login' : 'team.lft.ranks.notConfigured'), tone: 'warn' })
        account = true
      } else {
        out.push({ key: `err-${p.id}`, text: t(r.code === 'not-found' ? 'team.lft.ranks.notFound' : 'team.lft.ranks.error', { name: p.name }), tone: 'warn' })
      }
    }
    if (p.champions.length === 0) out.push({ key: `champ-${p.id}`, text: t('team.lft.noChampions', { name: p.name }), tone: 'info' })
  }
  return out
}
