import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Crown, Loader2, LogOut, MessageSquare, Plus, Star, Ticket, Trash2, UserMinus, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { ChoiceRail, CodeTicket, GamePanel, ToggleChip, TogglePanel } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { ToastAction } from '@/components/ui/toast'
import { isChannelStaffRole } from '@/lib/discordBotCore'
import { collabErrorKey, type Group, type GroupKind, type GroupRole, type StaffRole } from '@/lib/collab'
import { cn } from '@/lib/utils'
import { ASSIGNABLE_ROLES, ASSIGNABLE_STAFF_ROLES, canChangeRoles, canEditCalendar, effectiveRoles, isFullStaff } from '@/lib/permissions'
import { GroupLogo, GroupLogoEditor } from '@/components/Coaching/GroupLogo'
import { RiotIdChecks } from '@/components/Coaching/RiotIdChecks'
import { useActiveGroupStore } from '@/store/useActiveGroupStore'
import { useUserStore } from '@/store/useUserStore'
import { parseRiotIdInput } from '@/lib/groupTeamSyncCore'
import { useWellbeingConsent } from '@/hooks/useWellbeingConsent'
import { WellbeingConsentDialog } from '@/components/Wellbeing/WellbeingConsentDialog'
import { DiscordUnlinkButton } from '@/components/team/DiscordUnlinkButton'
import { PovConsentBlock } from '@/components/TeamSession/sessionPov'
import { StaffTagMenu, WhoCanWhatCard, hasStaffTags } from '@/components/team/StaffTagMenu'
import { TransferOwnershipDialog } from '@/components/team/TransferOwnershipDialog'
import { PackOversightBlock } from '@/components/team/PackOversightNotice'
import { useMemberLooks } from '@/pages/Team/ChampionPoolBoard'
import { bannerUrl, iconUrl } from '@/lib/profile'
import { isHeadCoach, lot25ErrorKey, type StaffTag } from '@/lib/planningStaffView'

interface Props {
  groups: Group[]
  /** The group picked in the page header: the one shown in detail. */
  active: Group | null
  myUserId: string
  reload: () => Promise<void>
  /** More cards for the right column (Management: the notification preferences). */
  aside?: React.ReactNode
}

/** Every group in one block: three rows visible, the rest scrolls. A row
 *  picks the group for the whole page (and Stats collectives). */
function GroupList({ groups, active }: { groups: Group[]; active: Group | null }) {
  const { t } = useTranslation()
  const setGroupId = useActiveGroupStore((s) => s.setGroupId)
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Users className="h-5 w-5 text-hextech-gold" />{t('coaching.groups.mine', { count: groups.length })}
        </CardTitle>
        <CardDescription>{t('coaching.groups.mineDesc')}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* 3 rows of 3.5rem + 2 gaps of 0.375rem; more groups scroll inside. */}
        <ul className="max-h-[11.25rem] space-y-1.5 overflow-y-auto pr-1">
          {groups.map((g) => {
            const on = g.id === active?.id
            return (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => setGroupId(g.id)}
                  aria-pressed={on}
                  className={cn(
                    'flex h-14 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm transition-colors',
                    on ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim hover:bg-hextech-elevated',
                  )}
                >
                  <GroupLogo group={g} className="h-8 w-8" />
                  {/* Audit v2 (07/12): the name on its own line (in the 360 px column it shrank to « A… »). */}
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate font-medium', on ? 'text-hextech-gold-bright' : 'text-hextech-text-bright')}>{g.name}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] text-hextech-text-dim">
                      <span className="shrink-0">{t(`coaching.kinds.${g.kind}`)}</span>
                      <span aria-hidden>·</span>
                      <span className="shrink-0 text-hextech-gold">{t(`coaching.roles.${g.myRole}`)}</span>
                      <span aria-hidden>·</span>
                      <span className="truncate tabular-nums">{t('coaching.groups.memberCount', { count: g.members.length })}</span>
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

export function GroupsSection({ groups, active, myUserId, reload, aside }: Props) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<GroupKind>('team')
  const [code, setCode] = useState('')
  // The Riot account the group will know this member by: the app's own on
  // desktop, typed on the web (which has none).
  const user = useUserStore((s) => s.user)
  const localRiotId = user?.summonerName && user.tagLine ? `${user.summonerName}#${user.tagLine}` : null
  const [typedRiotId, setTypedRiotId] = useState('')
  const joinRiotId = localRiotId ?? parseRiotIdInput(typedRiotId)
  const [busy, setBusy] = useState<string | null>(null)
  // 03/12: groups where I publish my session POV on YouTube (the hint then no longer says the videos stay on the PC).
  const [povOn, setPovOn] = useState<Record<string, boolean>>({})
  const { granted: wellbeingGranted, available: consentApi, set: setWellbeingConsent } = useWellbeingConsent()
  const [consentAskOpen, setConsentAskOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Group | null>(null)
  // Audit v2 (07/12): a role change asks first (one click used to change a member's rights at once).
  const [pendingRole, setPendingRole] = useState<{ g: Group; userId: string; who: string; role: Exclude<GroupRole, 'owner'> } | null>(null)
  // 10/12: the owner hands the group to a member (team link generator: the generator keeps an eye, as analyst by default).
  const [pendingTransfer, setPendingTransfer] = useState<{ g: Group; userId: string; who: string } | null>(null)
  const [invites, setInvites] = useState<Record<string, string>>({})
  const [inviteRole, setInviteRole] = useState<Record<string, Exclude<GroupRole, 'owner'>>>({})
  // 07/12: the members' profile icon and background, for their cards.
  const looks = useMemberLooks()

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try { await fn() } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(null) }
  }
  // Lot 25: the owner sets a member's staff tag (a coach's level, the group's referent manager).
  const tagsEditable = !!window.api.collabSetMemberCoachLevel && !!window.api.collabSetReferentManager
  const setTag = async (g: Group, m: Group['members'][number], choice: StaffTag | 'none') => {
    setBusy(`tag-${m.userId}`)
    try {
      if (choice === 'referent') await window.api.collabSetReferentManager!(g.id, m.userId)
      else {
        if (choice === 'head' || choice === 'assistant') await window.api.collabSetMemberCoachLevel!(g.id, m.userId, choice)
        // The referent tag shows first: another tag (or none) takes it back.
        if (g.referentManager === m.userId) await window.api.collabSetReferentManager!(g.id, null)
      }
      await reload()
      toast({ title: t('staffTags.changed', { name: (m.displayName || m.riotId || '—').split('#')[0], tag: t(`staffTags.option.${choice}.label`) }) })
    } catch (err) {
      toast({ title: t(lot25ErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(null) }
  }

  const create = () => run('create', async () => {
    await window.api.collabCreateGroup(name.trim(), kind)
    setName('')
    await reload()
  })

  const join = () => run('join', async () => {
    if (!joinRiotId) throw new Error('RIOT_ACCOUNT_REQUIRED')
    await window.api.collabJoin(code.trim(), localRiotId ? null : joinRiotId)
    setCode('')
    setTypedRiotId('')
    toast({ title: t('coaching.groups.joined'), variant: 'gold' })
    await reload()
  })

  const invite = (g: Group) => run(`invite-${g.id}`, async () => {
    const c = await window.api.collabCreateInvite(g.id, inviteRole[g.id] ?? 'player', 7)
    setInvites((prev) => ({ ...prev, [g.id]: c }))
  })

  const sharing = async (g: Group, patch: Partial<Group['sharing']>) => {
    setBusy(`share-${g.id}`)
    try {
      await window.api.collabSetSharing(g.id, { ...g.sharing, ...patch })
      await reload()
    } catch (err) {
      if ((err as Error)?.message?.includes('WELLBEING_CONSENT_REQUIRED')) {
        // Server trigger: share_wellbeing needs a granted consent.
        toast({
          title: t('coaching.errors.WELLBEING_CONSENT_REQUIRED'),
          variant: 'destructive',
          action: (
            <ToastAction altText={t('wellbeing.consent.giveConsent')} onClick={() => setConsentAskOpen(true)}>
              {t('wellbeing.consent.giveConsent')}
            </ToastAction>
          ),
        })
      } else {
        toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
      }
    } finally {
      setBusy(null)
    }
  }

  const roleLabel = (r: GroupRole) => t(`coaching.roles.${r}`)
  /** #39: the staff roles held on top of the main role (none before the migration). */
  const extraRoles = (role: GroupRole, staffRoles?: StaffRole[]): StaffRole[] => (staffRoles ?? []).filter((r) => r !== role)

  return (
    <div className="space-y-3 xl:h-full">
      <WellbeingConsentDialog
        open={consentAskOpen}
        onOpenChange={setConsentAskOpen}
        onDecide={async (yes) => {
          if (yes) await run('wellbeing-consent', async () => { await setWellbeingConsent(true) })
          setConsentAskOpen(false)
        }}
      />
      <ConfirmDialog
        open={pendingDelete != null}
        onOpenChange={(open) => { if (!open) setPendingDelete(null) }}
        title={t('coaching.groups.delete')}
        description={pendingDelete ? t('coaching.groups.deleteConfirm', { name: pendingDelete.name }) : undefined}
        onConfirm={() => {
          const g = pendingDelete
          if (g) void run(`del-${g.id}`, async () => { await window.api.collabDeleteGroup(g.id, 'DELETE'); await reload() })
        }}
      />
      <ConfirmDialog
        open={pendingRole != null}
        onOpenChange={(open) => { if (!open) setPendingRole(null) }}
        title={pendingRole ? t('coaching.groups.roleConfirm.title', { name: pendingRole.who }) : ''}
        description={pendingRole ? t('coaching.groups.roleConfirm.desc', { name: pendingRole.who, role: roleLabel(pendingRole.role) }) : undefined}
        confirmLabel={t('coaching.groups.roleConfirm.confirm')}
        destructive={false}
        onConfirm={() => {
          const p = pendingRole
          if (p) void run(`role-${p.userId}`, async () => {
            await window.api.collabSetMemberRole(p.g.id, p.userId, p.role)
            await reload()
            toast({ title: t('coaching.groups.roleChanged', { name: p.who, role: roleLabel(p.role) }) })
          })
        }}
      />
      <TransferOwnershipDialog
        open={pendingTransfer != null}
        onOpenChange={(open) => { if (!open) setPendingTransfer(null) }}
        memberName={pendingTransfer?.who.split('#')[0] ?? ''}
        onConfirm={(mine) => {
          const p = pendingTransfer
          if (p) void run(`owner-${p.userId}`, async () => {
            await window.api.collabTransferOwnership!(p.g.id, p.userId, mine)
            await reload()
            toast({ title: t('coaching.groups.transfer.done', { name: p.who.split('#')[0] }), variant: 'gold' })
          })
        }}
      />
      {/* Layout audit 02/12: the picked group (members, roles, invites) on the left; creating / joining a group and the
          list of groups on the right. Audit v2 (07/12): from xl each column scrolls in its own area, both as tall as the
          tab (the right one was a sticky box cut at its bottom). */}
      <div className="grid items-start gap-3 xl:h-full xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3 xl:h-full xl:overflow-y-auto xl:pr-1">

      {/* The group picked (here or in the page header) in detail. */}
      {active && [active].map((g) => {
        // Inviting (create_group_invite RPC) is still is_group_staff-gated —
        // a manager would see this UI but get a server-side 403 otherwise. Lot 25: is_full_staff (not the assistant coach).
        const staff = isFullStaff(g.myRole, g.myStaffRoles, g.myCoachLevel)
        const management = canEditCalendar(g.myRole, !!g.members.find((m) => m.userId === myUserId)?.isCaptain, g.myStaffRoles, g.myCoachLevel)
        return (
          <Card key={g.id}>
            <CardHeader className="pb-2 pt-4">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                <GroupLogo group={g} className="h-9 w-9" />
                {g.name}
                <span className="rounded bg-hextech-elevated px-2 py-0.5 text-xs text-hextech-text-dim">{t(`coaching.kinds.${g.kind}`)}</span>
                <span className="rounded bg-hextech-gold/10 px-2 py-0.5 text-xs text-hextech-gold">{roleLabel(g.myRole)}</span>
                {extraRoles(g.myRole, g.myStaffRoles).map((r) => (
                  <span key={r} className="rounded bg-hextech-gold/10 px-2 py-0.5 text-xs text-hextech-gold">{roleLabel(r)}</span>
                ))}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pb-4">
              {/* Layout audit 02/12: the logo and « je joue aussi » side by side, one line per member (staff boxes included). */}
              <div className="grid items-stretch gap-3 empty:hidden lg:grid-cols-2">
              {management && <GroupLogoEditor group={g} onChanged={reload} />}
              {/* #48: the owner can also be one of the group's players. Hidden before the migration (no field) or
                  without the IPC. The main process reloads the groups after the change. */}
              {g.myRole === 'owner' && g.myAlsoPlays !== undefined && window.api.collabSetMyAlsoPlays && (
                <TogglePanel
                  checked={g.myAlsoPlays}
                  disabled={busy !== null}
                  title={t('coaching.groups.alsoPlays.label')}
                  hint={t('coaching.groups.alsoPlays.hint')}
                  onCheckedChange={(plays) => {
                    void run(`also-plays-${g.id}`, async () => {
                      await window.api.collabSetMyAlsoPlays!(g.id, plays)
                      await reload()
                    })
                  }}
                />
              )}
              </div>
              {/* #38: Riot ID check problems (conflict, not found), for the staff. */}
              {(staff || effectiveRoles(g.myRole, g.myStaffRoles).includes('manager')) && (
                <RiotIdChecks
                  group={g}
                  myUserId={myUserId}
                  onRemove={g.myRole === 'owner'
                    ? (m) => run(`rm-${m.userId}`, async () => { await window.api.collabRemoveMember(g.id, m.userId); await reload() })
                    : undefined}
                />
              )}
              {/* 10/12 (Cyber IP1): a team-link group whose creator keeps staff access during the beta. */}
              <PackOversightBlock groupId={g.id} />
              {g.myRole === 'owner' && g.kind === 'team' && hasStaffTags(g) && (() => {
                const heads = g.members.filter((m) => isHeadCoach(m)).map((m) => (m.displayName || m.riotId || '—').split('#')[0])
                const ref = g.members.find((m) => m.userId === g.referentManager)
                return (
                  <p className="rounded-lg border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs text-hextech-text-bright" data-testid="staff-tags-banner">
                    {heads.length > 0 && <>{t('staffTags.bannerHeads', { count: heads.length, names: heads.join(', ') })} </>}
                    {ref ? t('staffTags.bannerReferent', { name: (ref.displayName || ref.riotId || '—').split('#')[0] }) : t('staffTags.bannerNoReferent')}
                  </p>
                )
              })()}
              {/* 06/12 (user: « on dirait une vieille app de ressources humaines »): a roster of member cards — the role as a
                  switcher, the extra staff roles as toggle chips, captain and removal as icon buttons. 07/12 (user): the
                  member's profile background on the top 40 %, their icon centred on it, the rest centred; every card the
                  same height (the owner's too); captain and removal in the top corners. No look shared: the theme's
                  default background and the initial. */}
              <ul className="grid auto-rows-fr gap-2 lg:grid-cols-2" aria-label={t('coaching.groups.membersLabel')}>
                {g.members.map((m) => {
                  const who = m.displayName || m.riotId || '—'
                  const ownerChips = g.myRole === 'owner' && m.role !== 'owner' && m.staffRoles !== undefined && !!window.api.collabSetMemberStaffRoles
                  const riotIssue = (staff || effectiveRoles(g.myRole, g.myStaffRoles).includes('manager')) && (m.puuidStatus === 'conflict' || m.puuidStatus === 'not_found')
                  const look = looks.find((l) => l.userId === m.userId)
                  const banner = look?.bannerId ? bannerUrl(look.bannerId) : null
                  const icon = look?.iconId ? iconUrl(look.iconId) : null
                  return (
                  <li key={m.userId} className="gc-card gc-member" data-two-corners={g.myRole === 'owner' && m.userId !== myUserId && window.api.collabTransferOwnership ? '' : undefined} data-tone={riotIssue ? 'warn' : m.role === 'owner' ? 'owner' : m.role !== 'player' || (m.staffRoles ?? []).length > 0 ? 'staff' : undefined}>
                    <div className="gc-member-band" aria-hidden>
                      {banner && <img src={banner} alt="" draggable={false} />}
                    </div>
                    <div className="gc-member-corners">
                      <span className="flex gap-1">
                        {g.myRole === 'owner' ? (
                          <button type="button" className="gc-corner-btn" aria-pressed={m.isCaptain}
                            title={m.isCaptain ? t('coaching.groups.unsetCaptain') : t('coaching.groups.setCaptain')}
                            aria-label={`${m.isCaptain ? t('coaching.groups.unsetCaptain') : t('coaching.groups.setCaptain')} · ${who}`}
                            disabled={busy !== null}
                            onClick={() => run(`captain-${m.userId}`, async () => { await window.api.collabSetCaptain(g.id, m.userId, !m.isCaptain); await reload() })}>
                            <Star className={cn('h-4 w-4', m.isCaptain && 'fill-current')} aria-hidden />
                          </button>
                        ) : m.isCaptain ? (
                          <span className="gc-corner-btn" aria-pressed><Star className="h-4 w-4 fill-current" aria-label={t('coaching.groups.captain')} /></span>
                        ) : null}
                        {/* 10/12: hand the group to this member (one owner per group; I keep a role). */}
                        {g.myRole === 'owner' && m.userId !== myUserId && window.api.collabTransferOwnership && (
                          <button type="button" className="gc-corner-btn" title={t('coaching.groups.transfer.button')} aria-label={`${t('coaching.groups.transfer.button')} · ${who}`}
                            disabled={busy !== null}
                            onClick={() => setPendingTransfer({ g, userId: m.userId, who })}>
                            <Crown className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </span>
                      {g.myRole === 'owner' && m.userId !== myUserId && (
                        <button type="button" className="gc-corner-btn" data-danger title={t('coaching.groups.remove')} aria-label={`${t('coaching.groups.remove')} · ${who}`}
                          disabled={busy !== null}
                          onClick={() => run(`rm-${m.userId}`, async () => { await window.api.collabRemoveMember(g.id, m.userId); await reload() })}>
                          <UserMinus className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </div>
                    {/* 07/12 (user's sketch): the name over the background (a blurred shadow behind its letters), the icon
                        astride the background's lower edge, then the role, then « Aussi staff ». */}
                    <div className="gc-member-top">
                      <span className="gc-member-name">
                        <span className="truncate">{who.split('#')[0]}</span>
                        {m.userId === myUserId && <span className="shrink-0 text-xs font-medium opacity-80">({t('coaching.comments.you')})</span>}
                        {riotIssue && (
                          <span className="shrink-0 rounded bg-grave/80 px-1.5 py-0.5 text-[10px] font-semibold text-white [text-shadow:none]">
                            {t(m.puuidStatus === 'conflict' ? 'coaching.groups.riotChecks.badgeConflict' : 'coaching.groups.riotChecks.badgeNotFound')}
                          </span>
                        )}
                      </span>
                      <span className="gc-member-icon" aria-hidden>
                        {icon ? <img src={icon} alt="" draggable={false} /> : who.trim().charAt(0).toUpperCase()}
                      </span>
                    </div>
                    <div className="gc-member-body">
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {canChangeRoles(g.myRole) && m.role !== 'owner' && m.userId !== myUserId ? (
                          <ChoiceRail size="sm" label={t('coaching.groups.changeRole', { name: who })} value={m.role as Exclude<GroupRole, 'owner'>}
                            disabled={busy !== null} busy={busy === `role-${m.userId}`}
                            options={ASSIGNABLE_ROLES.map((r) => ({ id: r, label: roleLabel(r) }))}
                            onChange={(v) => { if (v !== m.role) setPendingRole({ g, userId: m.userId, who, role: v }) }} />
                        ) : <span className="gc-tag">{roleLabel(m.role)}</span>}
                        {/* #48: an owner who also plays. */}
                        {m.role === 'owner' && m.alsoPlays && <span className="gc-tag" data-muted>{roleLabel('player')}</span>}
                        {/* #39: staff roles held on top of the main role (the owner sees them as chips below). */}
                        {!ownerChips && extraRoles(m.role, m.staffRoles).map((r) => <span key={r} className="gc-tag">{roleLabel(r)}</span>)}
                        {/* Lot 25: the staff tag (owner: « Changer »). */}
                        {g.kind === 'team' && hasStaffTags(g) && (
                          <StaffTagMenu group={g} member={m} canEdit={g.myRole === 'owner' && tagsEditable} busy={busy === `tag-${m.userId}`}
                            onPick={(c) => { void setTag(g, m, c) }} />
                        )}
                      </div>
                      {m.role === 'owner' && <p className="max-w-[26rem] text-xs text-ink-low">{t('coaching.groups.ownerHolds')}</p>}
                      {/* #39: the owner adds staff roles on top of a member's main role (not for the owner, who holds
                          them all). Hidden before the migration (no staffRoles field) or without the IPC. */}
                      {ownerChips && (
                        <fieldset className="flex flex-wrap items-center justify-center gap-1.5">
                          <legend className="sr-only">{t('coaching.groups.staffRoles.legend', { name: who })}</legend>
                          <span className="gc-label mr-1" aria-hidden>{t('coaching.groups.staffRoles.label')}</span>
                          {ASSIGNABLE_STAFF_ROLES.filter((r) => r !== m.role).map((r) => {
                            const held = (m.staffRoles ?? []).includes(r)
                            return (
                              <ToggleChip key={r} pressed={held} disabled={busy !== null}
                                onPressedChange={() => run(`staff-${m.userId}`, async () => {
                                  const current = (m.staffRoles ?? []).filter((x) => x !== m.role)
                                  const next: StaffRole[] = held ? current.filter((x) => x !== r) : [...current, r]
                                  await window.api.collabSetMemberStaffRoles!(g.id, m.userId, next)
                                  await reload()
                                  toast({ title: t('coaching.groups.staffRoles.changed', { name: who }) })
                                })}>
                                {roleLabel(r)}
                              </ToggleChip>
                            )
                          })}
                          {busy === `staff-${m.userId}` && <Loader2 className="h-3 w-3 animate-spin text-ink-low" aria-hidden />}
                        </fieldset>
                      )}
                    </div>
                  </li>
                  )
                })}
              </ul>

              {/* #39: a player who is also manager (staff role) manages the Discord link too. */}
              {isChannelStaffRole(effectiveRoles(g.myRole, g.myStaffRoles)) && (
                <GamePanel title={t('discordUnlink.sectionTitle')} icon={<MessageSquare className="h-4 w-4" />} aside={<DiscordUnlinkButton groupId={g.id} groupName={g.name} />}>
                  <p className="text-xs text-ink-low">{t('discordUnlink.sectionHint')}</p>
                </GamePanel>
              )}

              {staff && (
                <GamePanel title={t('coaching.groups.inviteTitle')} icon={<Ticket className="h-4 w-4" />}>
                  <div className="flex flex-wrap items-center gap-2">
                    <ChoiceRail label={t('a11y.inviteRole')} value={inviteRole[g.id] ?? 'player'}
                      onChange={(v) => setInviteRole((p) => ({ ...p, [g.id]: v }))}
                      options={([
                        { id: 'player', label: roleLabel('player') },
                        { id: 'analyst', label: roleLabel('analyst') },
                        ...(g.myRole === 'owner' ? [{ id: 'coach', label: roleLabel('coach') }, { id: 'manager', label: roleLabel('manager') }] : []),
                      ] as Array<{ id: Exclude<GroupRole, 'owner'>; label: string }>)} />
                    <Button size="sm" onClick={() => invite(g)} disabled={busy !== null} className="gap-1.5">
                      {busy === `invite-${g.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
                      {t('coaching.groups.invite')}
                    </Button>
                    {invites[g.id] && (
                      <CodeTicket code={invites[g.id]} copyLabel={t('coaching.groups.copy')}
                        onCopy={() => { navigator.clipboard.writeText(invites[g.id]); toast({ title: t('coaching.groups.copied') }) }} />
                    )}
                  </div>
                  {invites[g.id] && <p className="mt-2 text-xs text-ink-low">{t('coaching.groups.inviteHint')}</p>}
                </GamePanel>
              )}

              {g.myRole !== 'owner' && (
                <GamePanel title={t('coaching.sharing.title')} className="space-y-2">
                  {([
                    ['shareReviews', 'coaching.sharing.reviews'],
                    ['shareStats', 'coaching.sharing.stats'],
                    ['shareTeam', 'coaching.sharing.team'],
                    ['shareWellbeing', 'coaching.sharing.wellbeing'],
                  ] as const).map(([key, label]) => {
                    // CyberSecurity: wellbeing can only be shared once the user agreed to store it.
                    // Turning it off stays possible at any time.
                    const blocked = key === 'shareWellbeing' && consentApi && !wellbeingGranted && !g.sharing[key]
                    return (
                      <div key={key} className="space-y-1">
                        <TogglePanel checked={g.sharing[key]} disabled={busy !== null || blocked} title={t(label)}
                          describedBy={blocked ? `wb-consent-${g.id}` : undefined}
                          onCheckedChange={(v) => sharing(g, { [key]: v })} />
                        {blocked && (
                          <p id={`wb-consent-${g.id}`} className="text-xs text-hextech-text-dim">
                            {t('wellbeing.consent.shareBlocked')}{' '}
                            <button type="button" className="text-hextech-gold underline underline-offset-2 hover:text-hextech-gold-bright" onClick={() => setConsentAskOpen(true)}>
                              {t('wellbeing.consent.giveConsent')}
                            </button>
                          </p>
                        )}
                      </div>
                    )
                  })}
                  {/* 03/12: my POV of the team sessions on YouTube (hidden until the server has it). */}
                  <PovConsentBlock groupId={g.id} disabled={busy !== null} riotStatus={g.members.find((m) => m.userId === myUserId)?.puuidStatus ?? null} onEnabled={(on) => setPovOn((m) => (m[g.id] === on ? m : { ...m, [g.id]: on }))} />
                  <p className="text-xs text-hextech-text-dim">{t(povOn[g.id] ? 'coaching.sharing.hintPov' : 'coaching.sharing.hint')}</p>
                </GamePanel>
              )}

              <div className="flex justify-end">
                {g.myRole === 'owner' ? (
                  <Button size="sm" variant="ghost" className="gap-1 text-hextech-red" disabled={busy !== null}
                    onClick={() => setPendingDelete(g)}>
                    <Trash2 className="h-3.5 w-3.5" />{t('coaching.groups.delete')}
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" className="gap-1" disabled={busy !== null}
                    onClick={() => run(`leave-${g.id}`, async () => { await window.api.collabLeave(g.id); await reload() })}>
                    <LogOut className="h-3.5 w-3.5" />{t('coaching.groups.leave')}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )
      })}
      </div>
      <div className="space-y-3 xl:h-full xl:overflow-y-auto xl:pr-1">
      {active && active.kind === 'team' && hasStaffTags(active) && <WhoCanWhatCard />}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-hextech-gold" />{t('coaching.groups.title')}
          </CardTitle>
          <CardDescription>{t('coaching.groups.desc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create() }}>
            <div className="text-sm font-medium text-hextech-text-bright">{t('coaching.groups.create')}</div>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('coaching.groups.namePlaceholder')} />
            <div className="flex flex-wrap items-center gap-2">
              <ChoiceRail label={t('a11y.groupKind')} value={kind} onChange={(v) => setKind(v)}
                options={[{ id: 'team' as GroupKind, label: t('coaching.kinds.team') }, { id: 'coaching' as GroupKind, label: t('coaching.kinds.coaching') }]} />
              <Button type="submit" disabled={!name.trim() || busy !== null} className="gap-1">
                {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {t('common.create')}
              </Button>
            </div>
          </form>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (code.trim() && joinRiotId) join() }}>
            <div className="text-sm font-medium text-hextech-text-bright">{t('coaching.groups.join')}</div>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={16} placeholder="ABCD2345EF" className="gc-code-input" aria-label={t('coaching.groups.join')} />
            {localRiotId ? (
              <p className="text-xs text-hextech-text-dim">{t('coaching.groups.joinAs', { riotId: localRiotId })}</p>
            ) : (
              <div className="space-y-1">
                <Input value={typedRiotId} onChange={(e) => setTypedRiotId(e.target.value)} maxLength={40} placeholder={t('coaching.groups.riotIdPlaceholder')} aria-label={t('coaching.groups.riotIdLabel')} />
                <p className={cn('text-xs', typedRiotId && !joinRiotId ? 'text-hextech-red' : 'text-hextech-text-dim')}>{t(typedRiotId && !joinRiotId ? 'coaching.groups.riotIdInvalid' : 'coaching.groups.riotIdHint')}</p>
              </div>
            )}
            <Button type="submit" variant="outline" disabled={!code.trim() || !joinRiotId || busy !== null}>
              {busy === 'join' && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              {t('coaching.groups.joinButton')}
            </Button>
          </form>
        </CardContent>
      </Card>

      {groups.length > 0 && <GroupList groups={groups} active={active} />}
      {aside}
      </div>
      </div>
    </div>
  )
}
