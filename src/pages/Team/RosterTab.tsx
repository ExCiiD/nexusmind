import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/useToast'
import { Save, X } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RoleGlyph } from '@/components/team/RoleGlyph'
import type { AwardHolder, Team, TeamMember } from '@/lib/ipc'
import type { CardChampion, MemberLook } from '@/lib/collab'
import { cardChoiceOf, frontChampion, isOwnMember } from '@/lib/cardChampionView'
import { CardSkinDialog } from '@/components/team/CardSkinDialog'
import { bestChampions, cardLookForMember, lookForMember, mainChampion, type LookSources } from '@/lib/playerCard'
import { useWeeklyAwards } from '@/hooks/useWeeklyAwards'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useProfilePrefs } from '@/components/Profile/ProfileCard'
import { useUserStore } from '@/store/useUserStore'
import { useBackgroundJobsStore } from '@/store/useBackgroundJobsStore'
import { EmptySlotCard, PlayerCard, type CardMvpStat } from './PlayerCard'
import { awardRaceRows } from '@/lib/weeklyAwardsCore'
import { AwardCardUploader } from './AwardCardUploader'
import { ROLES, type Role } from '@/lib/championRoles'
import { cn } from '@/lib/utils'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCollab } from '@/hooks/useCollab'
import { userKey } from '@/lib/groupQueries'
import { statsPlayerKeys } from '@/lib/tryoutsLogic'
import type { RosterEntry } from '@/lib/trials'
import { CARD_FRAMES, isCardFrameId, type CardFrameId } from '@/lib/cardFrameCore'
import { CardLookOverrideContext, useCardFrameChoice, useCardLook } from '@/components/team/cardBackgrounds'
import { DEFAULT_CARD_LOOK } from '@/lib/cardLookCore'
import { frameReach, SLOT_RESERVE, type FrameReach } from '@/components/team/AwardFrame'
import { LobbyFlames } from '@/components/team/LobbyFlames'
import { useTeamAura } from '@/components/team/useTeamAura'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { HelpCircle } from 'lucide-react'
import { awardStreak } from '@/lib/cardAwardCore'
import { awardFrameOf } from '@/lib/cardAwardCore'
const NO_LOOKS: MemberLook[] = []


// No width here: each field sets its own (a shared w-full would beat w-14).
const INPUT = 'rounded border border-hextech-border bg-hextech-dark px-2 py-1 text-xs'

interface RosterTabProps {
  team: Team | null
  loading: boolean
  onChange: () => void
  /** The cloud group's logo, on the cards' crest. */
  logoUrl?: string | null
  /** Extra actions for the top bar (the looking-for-team export). */
  actions?: ReactNode
  /** The roster is the group's players: no adding or removing here. Always
   *  true since 19/11/2026 (the only caller is Espace d'équipe). */
  groupManaged?: boolean
  /** Espace d'équipe: the card row fills the remaining height of the page, centred vertically, and the cards
   *  shrink to fit the window's height (a 1 : 1.75 card under the header and the action row). */
  fill?: boolean
  /** 29/11 tryouts: starters and subs. With a starter set, only the starters get a card; the others are listed under the cards. */
  lineup?: { roster: RosterEntry[]; panel?: ReactNode }
  /**
   * Refonte v2 (v2/27): what shows under a starter's card (champions, last 5 results, KDA). The Lobby passes it; until
   * Back serves that data it returns null and nothing is drawn (no empty boxes, no fake numbers).
   */
  cardFooter?: (member: TeamMember) => ReactNode
  /** Lot 9: the status frames a member holds (lineup, captain, trial, new, review streak); the awards are added here. */
  framesOf?: (member: TeamMember) => CardFrameId[]
  /** Lot 26: « Palmarès » on a card's back (the Lobby passes it for members with an account). */
  onPalmares?: (member: TeamMember) => (() => void) | undefined
}

/** Looks the members of my cloud groups shared (empty when signed out). */
function useMemberLooks(): MemberLook[] {
  // Perf gain 3: cached per cloud account (signed out or offline: initials and default banners).
  const { myUserId } = useCollab()
  const q = useCachedQuery<MemberLook[]>(myUserId ? userKey(myUserId, 'member-looks') : null, async () => {
    const l = await window.api.collabListMemberLooks?.()
    return Array.isArray(l) ? l : []
  })
  return q.data ?? NO_LOOKS
}

export function RosterTab({ team, loading, onChange, logoUrl, actions, fill = false, lineup, cardFooter, framesOf, onPalmares }: RosterTabProps) {
  const { t } = useTranslation()
  const [editingId, setEditingId] = useState<string | null>(null)
  /** #46.2: the card whose first champions (masteries, a few seconds) are being read. */
  const [quickId, setQuickId] = useState<string | null>(null)
  const { toast } = useToast()
  /** § 14: my card's choice once saved here (the shared looks are read once); undefined: as the looks say. */
  const [myCard, setMyCard] = useState<CardChampion | null | undefined>(undefined)
  /** The skin picker open for a champion of my card's back. */
  const [picking, setPicking] = useState<{ memberId: string; championId: string } | null>(null)

  const user = useUserStore((s) => s.user)
  const prefs = useProfilePrefs(user?.id)
  const looks = useMemberLooks()
  const lookSources = useMemo<LookSources>(() => ({
    me: user
      ? {
          puuid: user.puuid,
          riotId: user.tagLine ? `${user.summonerName}#${user.tagLine}` : user.summonerName,
          look: prefs ? { iconId: prefs.iconId, bannerId: prefs.bannerId } : null,
        }
      : null,
    looks,
  }), [user, prefs, looks])

  const { champions } = useAllChampions()
  const nameOf = useMemo(() => {
    const names = new Map(champions.map((c) => [c.key, c.name]))
    return (key: string) => names.get(key) ?? key
  }, [champions])

  const runAutoFill = useBackgroundJobsStore((s) => s.runAutoFill)
  const fetching = useBackgroundJobsStore((s) => !!team && s.jobs.some((j) => j.kind === 'autoFill' && j.label.includes(team.name)))

  // Weekly awards: reloaded when the roster changes.
  const rosterKey = (team?.members ?? []).map((m) => m.id).join(',')
  const awards = useWeeklyAwards(team?.id, rosterKey)
  // The team aura (DECISIONS 05/12): one tier for the whole roster.
  const aura = useTeamAura(team?.groupId)
  const auraTier = aura.tier
  const holdersOf = useMemo(() => {
    const by = new Map<string, AwardHolder[]>()
    for (const h of awards?.holders ?? []) by.set(h.memberId, [...(by.get(h.memberId) ?? []), h])
    return (memberId: string) => by.get(memberId) ?? []
  }, [awards])
  /** 05/12: the names in the award rankings (card back). */
  const memberName = useMemo(() => {
    const names = new Map((team?.members ?? []).map((m) => [m.id, m.displayName]))
    return (memberId: string) => names.get(memberId) ?? null
  }, [team?.members])
  const [frameChoice] = useCardFrameChoice()
  // 05/12 (user, 3rd ask: « à combien de points ils sont du MVP »): every card shows its player's MVP points for the
  // MVP's week and the gap to the MVP. Read from the MVP holder's ranking (the same week as the frame).
  const mvpOf = useMemo(() => {
    const holder = awards?.holders.find((h) => h.kind === 'mvp')
    const rows = holder ? awardRaceRows(holder) : []
    const by = new Map<string, CardMvpStat>(rows.map((r) => [r.memberId, { value: r.value, games: r.games, gap: r.gap, holder: r.holder, qualified: r.qualified }]))
    return (memberId: string): CardMvpStat | null => by.get(memberId) ?? null
  }, [awards])
  // 05/12: my card's look is shared with my groups, so a teammate's app draws my weekly award card as I see it.
  const [myCardLook] = useCardLook()
  const myCardLookKey = JSON.stringify(myCardLook)
  useEffect(() => {
    const share = window.api.collabSetMyCardLook
    if (!share) return
    const timer = setTimeout(() => { void share(JSON.parse(myCardLookKey)).catch(() => false) }, 2000)
    return () => clearTimeout(timer)
  }, [myCardLookKey])
  /** Every frame a member holds, highest first: this week's awards plus the status frames. */
  const heldOf = (member: TeamMember): CardFrameId[] => {
    const held = new Set<CardFrameId>([...holdersOf(member.id).map((h) => h.kind).filter(isCardFrameId), ...(framesOf?.(member) ?? [])])
    return CARD_FRAMES.filter((f) => held.has(f))
  }

  /** The award frame a member's card wears (one per set of awards), for the room it needs. */
  const reachOf = (member: TeamMember) => {
    const held = holdersOf(member.id)
    return frameReach(awardFrameOf(held.map((h) => h.kind)), awardStreak(held))
  }
  const flamesRoot = useRef<HTMLDivElement>(null)

  if (loading) return <Card className="p-6 text-center text-hextech-text-dim">{t('common.loading')}</Card>
  if (!team) {
    return (
      <Card className="p-6 text-center text-hextech-text-dim">
        {t('team.roster.noTeam', { defaultValue: 'Create a team above to start adding members.' })}
      </Card>
    )
  }

  const members = team.members ?? []
  // One card per lane; players beyond that (a sixth player, two on a lane)
  // are listed after the five, so nobody of the group is hidden.
  const starters = new Map<Role, TeamMember>()
  const others: TeamMember[] = []
  const lineupOf = (m: TeamMember) => {
    const keys = statsPlayerKeys(m)
    return lineup?.roster.find((r) => (r.key && keys.includes(r.key)) || statsPlayerKeys(r).some((k) => keys.includes(k)))?.lineup ?? null
  }
  const hasStarters = !!lineup?.roster.some((r) => r.lineup === 'starter')
  // With starters set, a lane's card goes to its starter and everyone else is listed under the cards.
  const ordered = hasStarters ? [...members].sort((a, b) => Number(lineupOf(b) === 'starter') - Number(lineupOf(a) === 'starter')) : members
  for (const m of ordered) {
    if (hasStarters && lineupOf(m) !== 'starter') continue
    const lane = m.role as Role
    if (ROLES.includes(lane) && !starters.has(lane)) starters.set(lane, m)
    else others.push(m)
  }

  const fetchChampions = async (member: TeamMember) => {
    // #46.2: the card's first champions within seconds (masteries, one Riot call), shown at once; then the full
    // pool in the background as before. 0 (pool not empty) or a failure: just the full pool.
    if (window.api.teamCardChampions) {
      setQuickId(member.id)
      try {
        const res = await window.api.teamCardChampions?.(member.id)
        if ((res?.upserted ?? 0) > 0) onChange()
      } catch { /* the full pool below still runs */ }
      finally { setQuickId(null) }
    }
    void runAutoFill({
      // The team name in the label lets the Champion Pool tab see the job too.
      label: t('team.roster.card.fetchJob', { team: team.name, name: member.displayName }),
      members: [member],
      scope: 'quick',
      onDone: () => onChange(),
    })
  }

  // § 14: the champion and skin on the front, and the picker on my own card.
  const canPick = !!window.api.collabSetMyCardChampion && !!window.api.collabListCardSkins
  const frontOf = (member: TeamMember) => {
    const own = isOwnMember(member, lookSources.me)
    const choice = own && myCard !== undefined ? myCard : cardChoiceOf(member, looks)
    const best = bestChampions(member.champPool)
    const front = frontChampion(choice, best.champions.map((c) => c.championKey), mainChampion(member.champPool))
    return { own, choice, best, front }
  }
  const saveMyCard = async (choice: CardChampion | null): Promise<boolean> => {
    const ok = await window.api.collabSetMyCardChampion?.(choice).catch(() => false)
    if (ok) {
      setMyCard(choice)
      toast({ title: t('team.roster.card.pick.saved') })
      return true
    }
    // Signed out, refused, or the database without the card columns yet (migration 20261120080011).
    toast({ title: t('team.roster.card.pick.saveFailed'), description: t('team.roster.card.pick.saveFailedHint'), variant: 'destructive' })
    return false
  }

  const card = (member: TeamMember, role: Role) => {
    const canFetch = !!(member.ign && member.tagLine && member.region)
    const { own, best, front } = frontOf(member)
    return (
      <PlayerCard
        key={member.id}
        member={member}
        role={role}
        onPalmares={onPalmares?.(member)}
        look={lookForMember(member, lookSources)}
        champions={best}
        team={{ name: team.name, tag: team.tag, logoUrl }}
        artChampion={front?.championId ?? null}
        artSkin={front?.skinNum ?? 0}
        picker={own && canPick && best.champions.length > 0
          ? { shownKey: front?.championId ?? null, onPick: (championId) => setPicking({ memberId: member.id, championId }) }
          : undefined}
        holders={holdersOf(member.id)}
        mvp={mvpOf(member.id)}
        memberName={memberName}
        totals={awards?.totals[member.id]}
        frames={heldOf(member)}
        frameChoice={own ? frameChoice : null}
        auraTier={auraTier}
        nameOf={nameOf}
        fetching={fetching || quickId === member.id}
        onFetch={canFetch ? () => { void fetchChampions(member) } : null}
        onEdit={() => setEditingId(member.id)}
        onRenameSeen={() => onChange()}
        editForm={editingId === member.id ? (
          <MemberEditForm
            member={member}
            members={members}
            onSave={() => { setEditingId(null); onChange() }}
            onCancel={() => setEditingId(null)}
          />
        ) : undefined}
      />
    )
  }

  // One slot per lane (the starter, else an empty slot), then the players beyond the five.
  const slots: Array<{ key: string; node: ReactNode; reach: FrameReach }> = [
    ...ROLES.map((role) => {
      const member = starters.get(role)
      if (!member) {
        return {
          key: role,
          reach: frameReach(null),
          node: (
            <EmptySlotCard role={role}>
              <p className="text-center text-[11px] text-hextech-text-dim">{t('team.roster.emptyFromGroup')}</p>
            </EmptySlotCard>
          ),
        }
      }
      const footer = cardFooter?.(member)
      return { key: member.id, reach: reachOf(member), node: footer ? <div className="flex flex-col gap-2">{card(member, role)}{footer}</div> : card(member, role) }
    }),
    ...others.map((m) => ({ key: m.id, reach: reachOf(m), node: card(m, (ROLES.includes(m.role as Role) ? m.role : 'TOP') as Role) })),
  ]
  /** The deepest frame below a card, the same under every slot so the cards' bottoms line up. */
  const deepest = Math.max(0, ...slots.map((x) => x.reach.bottom))
  /** One reserve for every slot (framed or not): the largest of the Lobby, so all the slots are the same size and the gaps equal. */
  const reserve = { x: Math.max(SLOT_RESERVE.x, ...slots.map((x) => x.reach.x)), top: Math.max(SLOT_RESERVE.top, ...slots.map((x) => x.reach.top)) }

  // 05/12: the weekly award cards of the winners, drawn off screen for the Discord bot's post (AwardCardUploader): each
  // winner of this roster with the frame of the awards they won and their own shared look (mine: this PC's).
  const me = members.find((m) => isOwnMember(m, lookSources.me))
  const awardCard = (puuid: string, kinds: AwardHolder['kind'][]) => {
    const member = members.find((m) => m.puuid === puuid)
    if (!member) return null
    const { best, front } = frontOf(member)
    const own = member.id === me?.id
    const role = (ROLES.includes(member.role as Role) ? member.role : 'TOP') as Role
    const weekHolders: AwardHolder[] = kinds.map((kind) => ({ kind, memberId: member.id, weekStart: '', live: false, value: 0, games: 0, streak: 1, race: [] }))
    const card = (
      <PlayerCard
        preview
        member={member}
        role={role}
        look={lookForMember(member, lookSources)}
        champions={best}
        team={{ name: team.name, tag: team.tag, logoUrl }}
        artChampion={front?.championId ?? null}
        artSkin={front?.skinNum ?? 0}
        holders={weekHolders}
        frames={CARD_FRAMES.filter((f) => (kinds as string[]).includes(f))}
        frameChoice={own ? frameChoice : null}
        nameOf={nameOf}
        fetching={false}
        onFetch={null}
        onEdit={() => undefined}
      />
    )
    // A teammate's card: their shared look, or the default one when they never shared it (never this PC's own).
    return own ? card : <CardLookOverrideContext.Provider value={cardLookForMember(member, looks) ?? DEFAULT_CARD_LOOK}>{card}</CardLookOverrideContext.Provider>
  }

  return (
    <TooltipProvider delayDuration={150}>
      <AwardCardUploader teamId={team.id} renderCard={awardCard} />
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* 05/12 (user): the roster's status line; how the roster is filled moved into the « ? ». */}
          <p className="flex min-w-0 items-center gap-2 text-xs" data-testid="roster-status">
            <span className="font-semibold text-hextech-text-bright">{t('team.roster.statusTitle', { team: team.name })}</span>
            {aura.known && (
              <span className="text-hextech-text-dim">
                {aura.streak > 0 ? t('team.roster.statusStreak', { count: aura.streak }) : t('team.roster.statusNoStreak')}
                {' · '}{t('team.roster.statusAura', { tier: aura.tier })}
              </span>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label={t('team.roster.fromGroup')} className="text-hextech-text-dim hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                  <HelpCircle className="h-3.5 w-3.5" />
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs text-xs">{t('team.roster.fromGroup')}</TooltipContent>
            </Tooltip>
          </p>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </div>

        {/* In a page that fills the window (DECISIONS 05/12: no page scroll), the cards and the subs share the room
            left: the subs' panel takes what the cards leave (its own scroll); when the cards themselves need more
            (two rows at 1024), this whole area scrolls inside, never the page. The cards keep their size. */}
        <div className={fill ? 'relative min-h-0 flex-1' : 'contents'}>
        <div className={fill ? 'absolute inset-0 flex flex-col gap-3 overflow-y-auto overflow-x-hidden' : 'contents'} data-testid={fill ? 'roster-area' : undefined}>
        {/* Room for the award frames (30/11): each card sits in a slot as wide as its OWN frame reaches past it
            (frameReach), and as tall as its own crown above plus the deepest frame of this Lobby below; the slots wrap,
            bottoms aligned. So the cards keep their 250 px, two frames never touch, and a tall crown (the triple) only
            raises its own row. */}
        <div
          ref={flamesRoot}
          className={cn('relative flex flex-wrap items-end justify-center gap-x-4 gap-y-4 [container-type:inline-size] [--cols:2] sm:[--cols:3] lg:[--cols:4] xl:[--cols:5]', fill && 'my-auto w-full shrink-0')}
          style={{
            // Under 18.5rem of header, tabs, actions and the flames' headroom, a card is 1.75 times as tall as it is wide.
            ...(fill ? { ['--card-max' as string]: 'min(250px, calc((100dvh - 18.5rem) / 1.75))' } : {}),
            // 2 / 3 / 4 / 5 cards a row as the width grows (5 from 1280 px: layout audit 02/12), never wider than 250 px
            // (or --card-max). The slot adds the frames' reach on both sides, so it is taken out of the share.
            ['--card-w' as string]: `min(var(--card-max, 250px), (100cqw / var(--cols) - 1rem) / ${(1 + 2 * reserve.x).toFixed(3)})`,
          }}
        >
          {/* The streak fire of every burning card, one canvas under the slots. */}
          <LobbyFlames root={flamesRoot} />
          {slots.map(({ key, node }) => (
            <div
              key={key}
              data-slot
              className="relative box-content shrink-0"
              style={{
                width: 'var(--card-w)',
                padding: `calc(${(reserve.top * 1.75).toFixed(3)} * var(--card-w)) calc(${reserve.x.toFixed(3)} * var(--card-w)) calc(${(deepest * 1.75).toFixed(3)} * var(--card-w))`,
              }}
            >
              {node}
            </div>
          ))}
        </div>
        {/* The subs and trials: in a page that fills the window, their own scrolling panel under the cards. */}
        {lineup?.panel && (fill ? (
          <div className="relative min-h-[52px] flex-1" data-testid="lineup-scroll">
            <div className="absolute inset-0 overflow-y-auto pr-1">{lineup.panel}</div>
          </div>
        ) : lineup.panel)}
        </div>
        </div>
        {picking && (() => {
          const member = members.find((m) => m.id === picking.memberId)
          if (!member) return null
          const { choice, best } = frontOf(member)
          const role = (ROLES.includes(member.role as Role) ? member.role : 'TOP') as Role
          return (
            <CardSkinDialog
              championId={picking.championId}
              championName={nameOf(picking.championId)}
              current={choice}
              onSave={saveMyCard}
              onClose={() => setPicking(null)}
              preview={(skinNum) => (
                <PlayerCard
                  preview
                  member={member}
                  role={role}
                  look={lookForMember(member, lookSources)}
                  champions={best}
                  team={{ name: team.name, tag: team.tag, logoUrl }}
                  artChampion={picking.championId}
                  artSkin={skinNum}
                  holders={holdersOf(member.id)}
                  mvp={mvpOf(member.id)}
                  memberName={memberName}
                  totals={awards?.totals[member.id]}
                  frames={heldOf(member)}
                  frameChoice={frameChoice}
                  nameOf={nameOf}
                  fetching={false}
                  onFetch={null}
                  onEdit={() => {}}
                />
              )}
            />
          )
        })()}
      </div>
    </TooltipProvider>
  )
}

/** Display name and lane. The Riot ID is the one the player joined the
 *  group with, so it isn't edited here. Picking a lane another player holds
 *  swaps the two. */
function MemberEditForm({ member, members, onSave, onCancel }: {
  member: TeamMember
  members: TeamMember[]
  onSave: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [displayName, setDisplayName] = useState(member.displayName)
  const [role, setRole] = useState<Role>((ROLES.includes(member.role as Role) ? member.role : 'TOP') as Role)

  const save = async () => {
    try {
      const holder = role !== member.role ? members.find((m) => m.id !== member.id && m.role === role) : undefined
      if (holder) await window.api.updateTeamMember(holder.id, { role: member.role })
      await window.api.updateTeamMember(member.id, { displayName: displayName.trim() || member.displayName, role })
      onSave()
    } catch (err) {
      toast({ title: t('team.roster.card.updateFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-1.5">
      <input
        autoFocus
        aria-label={t('team.roster.card.displayName')}
        placeholder={t('team.roster.card.displayName')}
        value={displayName}
        onChange={(e) => setDisplayName(e.target.value)}
        className={`${INPUT} w-full`}
      />
      <Select value={role} onValueChange={(v) => setRole(v as Role)}>
        <SelectTrigger className="h-8 w-full text-xs" aria-label={t('team.roster.card.lane')}><SelectValue /></SelectTrigger>
        <SelectContent>
          {ROLES.map((r) => (
            <SelectItem key={r} value={r}>
              <span className="flex items-center gap-1.5">
                <RoleGlyph role={r} className="h-3.5 w-3.5 text-hextech-gold" />
                {t(`team.roster.roles.${r}`, { defaultValue: r })}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex gap-1">
        <Button size="sm" className="flex-1" onClick={save}>
          <Save className="mr-1 h-3 w-3" />{t('team.roster.card.save')}
        </Button>
        <Button size="sm" variant="outline" aria-label={t('common.cancel')} onClick={onCancel}>
          <X className="h-3 w-3" />
        </Button>
      </div>
    </div>
  )
}
