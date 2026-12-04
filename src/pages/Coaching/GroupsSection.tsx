import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Loader2, LogOut, Plus, Star, Trash2, UserMinus, Users } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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
        {/* 3 rows of 3rem + 2 gaps of 0.375rem; more groups scroll inside. */}
        <ul className="max-h-[9.75rem] space-y-1.5 overflow-y-auto pr-1">
          {groups.map((g) => {
            const on = g.id === active?.id
            return (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => setGroupId(g.id)}
                  aria-pressed={on}
                  className={cn(
                    'flex h-12 w-full items-center gap-3 rounded-lg border px-3 text-left text-sm transition-colors',
                    on ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim hover:bg-hextech-elevated',
                  )}
                >
                  <GroupLogo group={g} className="h-8 w-8" />
                  <span className={cn('min-w-0 flex-1 truncate font-medium', on ? 'text-hextech-gold-bright' : 'text-hextech-text-bright')}>{g.name}</span>
                  <span className="shrink-0 rounded bg-hextech-elevated px-2 py-0.5 text-xs text-hextech-text-dim">{t(`coaching.kinds.${g.kind}`)}</span>
                  <span className="shrink-0 rounded bg-hextech-gold/10 px-2 py-0.5 text-xs text-hextech-gold">{t(`coaching.roles.${g.myRole}`)}</span>
                  <span className="w-20 shrink-0 text-right font-mono text-[11px] text-hextech-text-dim">{t('coaching.groups.memberCount', { count: g.members.length })}</span>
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
  const [invites, setInvites] = useState<Record<string, string>>({})
  const [inviteRole, setInviteRole] = useState<Record<string, Exclude<GroupRole, 'owner'>>>({})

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
    <div className="space-y-3">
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
      {/* Layout audit 02/12: the picked group (members, roles, invites) on the left; creating / joining a group and the
          list of groups in a sticky column on the right, at their content height. */}
      <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-3">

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
                <div className="rounded-lg border border-hextech-border-dim p-3 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-hextech-gold"
                    checked={g.myAlsoPlays}
                    disabled={busy !== null}
                    aria-describedby={`also-plays-hint-${g.id}`}
                    onChange={(e) => {
                      const plays = e.target.checked
                      void run(`also-plays-${g.id}`, async () => {
                        await window.api.collabSetMyAlsoPlays!(g.id, plays)
                        await reload()
                      })
                    }}
                  />
                  <span className="font-medium text-hextech-text-bright">{t('coaching.groups.alsoPlays.label')}</span>
                </label>
                <p id={`also-plays-hint-${g.id}`} className="mt-1 pl-6 text-xs text-hextech-text-dim">{t('coaching.groups.alsoPlays.hint')}</p>
                </div>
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
              <ul className="divide-y divide-hextech-border-dim rounded-lg border border-hextech-border-dim text-sm">
                {g.members.map((m) => (
                  <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1">
                    <span className="min-w-0 flex-1 truncate text-hextech-text-bright">
                      {m.displayName || m.riotId || '—'}
                      {m.userId === myUserId && <span className="ml-1 text-xs text-hextech-text-dim">({t('coaching.comments.you')})</span>}
                      {(staff || effectiveRoles(g.myRole, g.myStaffRoles).includes('manager')) && (m.puuidStatus === 'conflict' || m.puuidStatus === 'not_found') && (
                        <span className="ml-1.5 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          {t(m.puuidStatus === 'conflict' ? 'coaching.groups.riotChecks.badgeConflict' : 'coaching.groups.riotChecks.badgeNotFound')}
                        </span>
                      )}
                    </span>
                    <span className="order-3 flex items-center gap-2 text-xs text-hextech-text-dim">
                      {canChangeRoles(g.myRole) && m.role !== 'owner' && m.userId !== myUserId ? (
                        <Select
                          value={m.role}
                          disabled={busy !== null}
                          onValueChange={(v) => run(`role-${m.userId}`, async () => {
                            await window.api.collabSetMemberRole(g.id, m.userId, v as Exclude<GroupRole, 'owner'>)
                            await reload()
                            toast({ title: t('coaching.groups.roleChanged', { name: m.displayName || m.riotId || '—', role: roleLabel(v as GroupRole) }) })
                          })}
                        >
                          <SelectTrigger className="h-7 w-32 text-xs" aria-label={t('coaching.groups.changeRole', { name: m.displayName || m.riotId || '—' })}>
                            {busy === `role-${m.userId}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <SelectValue />}
                          </SelectTrigger>
                          <SelectContent>
                            {ASSIGNABLE_ROLES.map((r) => <SelectItem key={r} value={r}>{roleLabel(r)}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : roleLabel(m.role)}
                      {/* Lot 25: the staff tag (owner: « Changer »). */}
                      {g.kind === 'team' && hasStaffTags(g) && (
                        <StaffTagMenu group={g} member={m} canEdit={g.myRole === 'owner' && tagsEditable} busy={busy === `tag-${m.userId}`}
                          onPick={(c) => { void setTag(g, m, c) }} />
                      )}
                      {/* #48: an owner who also plays. */}
                      {m.role === 'owner' && m.alsoPlays && (
                        <span className="rounded bg-hextech-elevated px-1.5 py-0.5 text-[10px] text-hextech-text">{roleLabel('player')}</span>
                      )}
                      {/* #39: staff roles held on top of the main role. */}
                      {extraRoles(m.role, m.staffRoles).map((r) => (
                        <span key={r} className="rounded bg-hextech-gold/10 px-1.5 py-0.5 text-[10px] text-hextech-gold">{roleLabel(r)}</span>
                      ))}
                      {g.myRole === 'owner' ? (
                        <button
                          title={m.isCaptain ? t('coaching.groups.unsetCaptain') : t('coaching.groups.setCaptain')}
                          onClick={() => run(`captain-${m.userId}`, async () => { await window.api.collabSetCaptain(g.id, m.userId, !m.isCaptain); await reload() })}
                        >
                          <Star className={cn('h-3.5 w-3.5', m.isCaptain ? 'fill-hextech-gold text-hextech-gold' : 'hover:text-hextech-gold')} />
                        </button>
                      ) : m.isCaptain && (
                        <Star className="h-3.5 w-3.5 fill-hextech-gold text-hextech-gold" />
                      )}
                      {g.myRole === 'owner' && m.userId !== myUserId && (
                        <button title={t('coaching.groups.remove')} onClick={() => run(`rm-${m.userId}`, async () => { await window.api.collabRemoveMember(g.id, m.userId); await reload() })}>
                          <UserMinus className="h-3.5 w-3.5 hover:text-[#E24C3A]" />
                        </button>
                      )}
                    </span>
                    {/* #39: the owner adds staff roles on top of a member's main role (not for the owner, who holds
                        them all). Hidden before the migration (no staffRoles field) or without the IPC. */}
                    {g.myRole === 'owner' && m.role !== 'owner' && m.staffRoles !== undefined && window.api.collabSetMemberStaffRoles && (
                      <fieldset className="order-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-hextech-text-dim">
                        <legend className="sr-only">{t('coaching.groups.staffRoles.legend', { name: m.displayName || m.riotId || '—' })}</legend>
                        <span aria-hidden>{t('coaching.groups.staffRoles.label')}</span>
                        {ASSIGNABLE_STAFF_ROLES.filter((r) => r !== m.role).map((r) => {
                          const held = (m.staffRoles ?? []).includes(r)
                          return (
                            <label key={r} className="inline-flex cursor-pointer items-center gap-1.5 hover:text-hextech-text">
                              <input
                                type="checkbox"
                                className="h-3.5 w-3.5 accent-hextech-gold"
                                checked={held}
                                disabled={busy !== null}
                                onChange={() => run(`staff-${m.userId}`, async () => {
                                  const current = (m.staffRoles ?? []).filter((x) => x !== m.role)
                                  const next: StaffRole[] = held ? current.filter((x) => x !== r) : [...current, r]
                                  await window.api.collabSetMemberStaffRoles!(g.id, m.userId, next)
                                  await reload()
                                  toast({ title: t('coaching.groups.staffRoles.changed', { name: m.displayName || m.riotId || '—' }) })
                                })}
                              />
                              {roleLabel(r)}
                            </label>
                          )
                        })}
                        {busy === `staff-${m.userId}` && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
                      </fieldset>
                    )}
                  </li>
                ))}
              </ul>

              {/* #39: a player who is also manager (staff role) manages the Discord link too. */}
              {isChannelStaffRole(effectiveRoles(g.myRole, g.myStaffRoles)) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hextech-border-dim p-3">
                  <div>
                    <div className="text-sm font-medium text-hextech-text-bright">{t('discordUnlink.sectionTitle')}</div>
                    <p className="text-xs text-hextech-text-dim">{t('discordUnlink.sectionHint')}</p>
                  </div>
                  <DiscordUnlinkButton groupId={g.id} groupName={g.name} />
                </div>
              )}

              {staff && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={inviteRole[g.id] ?? 'player'} onValueChange={(v) => setInviteRole((p) => ({ ...p, [g.id]: v as Exclude<GroupRole, 'owner'> }))}>
                    <SelectTrigger aria-label={t('a11y.inviteRole')} className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="player">{roleLabel('player')}</SelectItem>
                      <SelectItem value="analyst">{roleLabel('analyst')}</SelectItem>
                      {g.myRole === 'owner' && <SelectItem value="coach">{roleLabel('coach')}</SelectItem>}
                      {g.myRole === 'owner' && <SelectItem value="manager">{roleLabel('manager')}</SelectItem>}
                    </SelectContent>
                  </Select>
                  <Button size="sm" variant="outline" onClick={() => invite(g)} disabled={busy !== null}>
                    {busy === `invite-${g.id}` && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                    {t('coaching.groups.invite')}
                  </Button>
                  {invites[g.id] && (
                    <span className="flex items-center gap-2 rounded border border-hextech-gold/40 px-2 py-1 font-mono text-sm text-hextech-gold">
                      {invites[g.id]}
                      <button title={t('coaching.groups.copy')} onClick={() => { navigator.clipboard.writeText(invites[g.id]); toast({ title: t('coaching.groups.copied') }) }}>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  )}
                  {invites[g.id] && <span className="text-xs text-hextech-text-dim">{t('coaching.groups.inviteHint')}</span>}
                </div>
              )}

              {g.myRole !== 'owner' && (
                <div className="space-y-2 rounded-lg border border-hextech-border-dim p-3">
                  <div className="text-sm font-medium text-hextech-text-bright">{t('coaching.sharing.title')}</div>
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
                        <label className="flex items-center justify-between gap-3 text-sm text-hextech-text">
                          <span>{t(label)}</span>
                          <Switch
                            checked={g.sharing[key]}
                            disabled={busy !== null || blocked}
                            onCheckedChange={(v) => sharing(g, { [key]: v })}
                            aria-describedby={blocked ? `wb-consent-${g.id}` : undefined}
                          />
                        </label>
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
                </div>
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
      <div className="space-y-3 xl:sticky xl:top-0 xl:max-h-[calc(100dvh-16.5rem)] xl:overflow-y-auto xl:pr-1">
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
            <div className="flex gap-2">
              <Select value={kind} onValueChange={(v) => setKind(v as GroupKind)}>
                <SelectTrigger aria-label={t('a11y.groupKind')} className="w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="team">{t('coaching.kinds.team')}</SelectItem>
                  <SelectItem value="coaching">{t('coaching.kinds.coaching')}</SelectItem>
                </SelectContent>
              </Select>
              <Button type="submit" disabled={!name.trim() || busy !== null} className="gap-1">
                {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {t('common.create')}
              </Button>
            </div>
          </form>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (code.trim() && joinRiotId) join() }}>
            <div className="text-sm font-medium text-hextech-text-bright">{t('coaching.groups.join')}</div>
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={16} placeholder="ABCD2345EF" />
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
