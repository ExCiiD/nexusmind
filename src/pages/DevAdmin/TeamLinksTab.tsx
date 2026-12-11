import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Copy, Crown, Link2, Loader2, Plus, RefreshCw, UserMinus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GamePanel } from '@/components/ui/game-controls'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { useDevAdminStore } from '@/lib/devadminStore'
import { TEAM_LINK_DAYS, TEAM_LINK_PLAYERS, TEAM_LINK_STAFF, teamLinkUsage, type TeamLink, type TeamLinkMember, type TeamLinkRole } from '@/lib/teamLinkCore'
import { cn } from '@/lib/utils'

// Cyber TA1: a short link, 3 to 7 days (7 by default).
const DAYS = TEAM_LINK_DAYS.map(String) as Array<`${typeof TEAM_LINK_DAYS[number]}`>
type Days = typeof DAYS[number]

const errorKey = (err: unknown): string => {
  const m = (err as Error)?.message ?? ''
  for (const code of ['TEAM_LINK_RATE_LIMITED', 'INVALID_NAME', 'TEAM_LINK_NOT_DEPLOYED', 'DEVADMIN_READ_ONLY', 'OWNER_FIXED', 'NOT_A_MEMBER', 'FORBIDDEN']) {
    if (m.includes(code)) return `devAdmin.teamLinks.errors.${code}`
  }
  return 'devAdmin.teamLinks.errors.failed'
}

/**
 * 11/12/2026 (DECISIONS 10/12, last line): the team invite links, in the DevAdmin area. The admin creates a NEW, EMPTY
 * team and its link (the admin is never a member), copies the link (shown once), then follows the seats per role:
 * 8 players (5 starters, 3 subs) and 5 staff since 20261212100100, read from the server's counts of the whole group
 * (members, guests, a waiting seat whose address is not confirmed yet), the owner never as staff. A new link
 * replaces the old one; revoke closes it. Nothing here while a DevAdmin view is open (read-only).
 */
export function TeamLinksTab() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const viewOpen = useDevAdminStore((s) => s.session !== null)
  const [links, setLinks] = useState<TeamLink[] | null>(null)
  const [name, setName] = useState('')
  const [days, setDays] = useState<Days>('7')
  const [busy, setBusy] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ groupId: string; url: string } | null>(null)
  const [revoking, setRevoking] = useState<TeamLink | null>(null)
  // Cyber TA1: the admin takes back control: a member becomes the owner, or loses their seat (both logged server side).
  const [acting, setActing] = useState<{ link: TeamLink; member: TeamLinkMember; kind: 'owner' | 'remove' } | null>(null)

  const load = useCallback(async () => {
    try { setLinks(await window.api.devAdminTeamLinks?.() ?? []) } catch (err) { setLinks([]); toast({ title: t(errorKey(err)), variant: 'destructive' }) }
  }, [t, toast])
  useEffect(() => { void load() }, [load])

  const copy = async (url: string) => {
    await navigator.clipboard.writeText(url).catch(() => {})
    toast({ title: t('devAdmin.teamLinks.copied'), variant: 'gold' })
  }
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try { await fn(); await load() } catch (err) { toast({ title: t(errorKey(err)), variant: 'destructive' }) } finally { setBusy(null) }
  }
  const create = () => run('create', async () => {
    const made = await window.api.devAdminTeamLinkCreate!(name.trim(), Number(days))
    setFresh(made); setName(''); await copy(made.url)
  })
  const renew = (l: TeamLink) => run(l.groupId, async () => {
    const url = await window.api.devAdminTeamLinkRenew!(l.groupId, Number(days))
    setFresh({ groupId: l.groupId, url }); await copy(url)
  })
  const act = (a: NonNullable<typeof acting>) => run(a.link.groupId, async () => {
    if (a.kind === 'owner') await window.api.devAdminTeamLinkSetOwner!(a.link.groupId, a.member.userId)
    else await window.api.devAdminTeamLinkRemoveSeat!(a.link.groupId, a.member.userId)
  })
  const revoke = (l: TeamLink) => run(l.groupId, async () => {
    await window.api.devAdminTeamLinkRevoke!(l.groupId)
    if (fresh?.groupId === l.groupId) setFresh(null)
  })

  const nameOk = name.trim().length >= 2 && name.trim().length <= 40
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  const freshName = fresh ? links?.find((l) => l.groupId === fresh.groupId)?.name : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <GamePanel title={t('devAdmin.teamLinks.newTitle')} icon={<Plus className="h-4 w-4" />} className="shrink-0">
        <div className="grid gap-x-6 gap-y-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <form className="space-y-2.5" onSubmit={(e) => { e.preventDefault(); if (nameOk && !viewOpen) void create() }}>
            <p className="text-xs text-ink-low">{t('devAdmin.teamLinks.newDesc')}</p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-[12rem] flex-1 space-y-1.5">
                <label htmlFor="tl-name" className="text-xs font-semibold text-ink-hi">{t('devAdmin.teamLinks.name')}</label>
                <Input id="tl-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t('devAdmin.teamLinks.namePlaceholder')} data-testid="team-link-name" />
              </div>
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-ink-hi">{t('devAdmin.teamLinks.duration')}</span>
                <FramedTabs role="radiogroup" label={t('devAdmin.teamLinks.duration')} value={days} onChange={setDays}
                  items={DAYS.map((d) => ({ id: d, label: t('devAdmin.teamLinks.days', { count: Number(d) }) }))} />
              </div>
              <Button type="submit" className="gap-1.5 disabled:text-ink-low" disabled={!nameOk || viewOpen || busy !== null} data-testid="team-link-create">
                {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Link2 className="h-4 w-4" aria-hidden />}{t('devAdmin.teamLinks.create')}
              </Button>
            </div>
            <p className="text-xs font-semibold text-grave">{t('devAdmin.teamLinks.sendHint')}</p>
            {viewOpen && <p className="text-xs text-grave">{t('devAdmin.teamLinks.viewOpen')}</p>}
          </form>
          <ul className="space-y-1 border-t border-rule pt-2 text-xs text-ink-low xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
            <li>{t('devAdmin.teamLinks.ruleCaps')}</li>
            <li>{t('devAdmin.teamLinks.ruleOwner')}</li>
            <li>{t('devAdmin.teamLinks.ruleSignup')}</li>
          </ul>
        </div>
        {fresh && (
          <div className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-brand/50 bg-brand/5 px-3 py-2" data-testid="team-link-fresh">
            <span className="shrink-0 text-xs font-semibold text-ink-hi">{t('devAdmin.teamLinks.freshTitle', { name: freshName ?? '' })}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-hi" title={fresh.url}>{fresh.url}</span>
            <Button size="sm" variant="outline" className="shrink-0 gap-1" onClick={() => { void copy(fresh.url) }}>
              <Copy className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.teamLinks.copy')}
            </Button>
            <p className="basis-full text-xs text-ink-low">{t('devAdmin.teamLinks.once')}</p>
          </div>
        )}
      </GamePanel>

      <GamePanel title={t('devAdmin.teamLinks.listTitle', { count: links?.length ?? 0 })} icon={<Users className="h-4 w-4" />} className="flex min-h-0 flex-1 flex-col gap-2">
        {links === null ? (
          <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden /></div>
        ) : links.length === 0 ? (
          <p className="text-sm text-ink-low">{t('devAdmin.teamLinks.empty')}</p>
        ) : (
          <ul className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto pr-1 xl:grid-cols-2" data-testid="team-links">
            {links.map((l) => {
              const u = teamLinkUsage(l)
              const expired = !l.revoked && !l.active
              return (
                <li key={l.groupId} className="space-y-2 rounded-lg border border-rule px-3 py-2.5" data-testid="team-link-row">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="min-w-0 truncate text-sm font-semibold text-ink-hi">{l.name}</span>
                    <span className={cn('text-xs', l.active ? 'text-win' : 'text-ink-low')}>
                      {l.revoked ? t('devAdmin.teamLinks.revoked') : expired ? t('devAdmin.teamLinks.expired') : t('devAdmin.teamLinks.activeUntil', { date: date(l.expiresAt) })}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-ink-low">
                      <Crown className={cn('h-3.5 w-3.5', l.hasOwner ? 'text-brand' : 'text-ink-low')} aria-hidden />
                      {l.hasOwner ? t('devAdmin.teamLinks.hasOwner') : t('devAdmin.teamLinks.noOwner')}
                    </span>
                    <div className="ml-auto flex gap-1.5">
                      <Button size="sm" variant="outline" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => { void renew(l) }}>
                        {busy === l.groupId ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}{t('devAdmin.teamLinks.renew')}
                      </Button>
                      {l.active && (
                        <Button size="sm" variant="ghost" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => setRevoking(l)}>
                          <Ban className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.teamLinks.revoke')}
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <SeatFamily title={t('devAdmin.teamLinks.players', { n: u.players, cap: l.caps.players })} full={u.players >= l.caps.players}
                      roles={TEAM_LINK_PLAYERS} link={l} usage={u} />
                    <SeatFamily title={t('devAdmin.teamLinks.staff', { n: u.staff, cap: l.caps.staff })} full={u.staff >= l.caps.staff}
                      roles={TEAM_LINK_STAFF} link={l} usage={u} />
                  </div>
                  {l.members.length > 0 && (
                    <ul className="divide-y divide-rule rounded-md border border-rule" data-testid="team-link-members">
                      {l.members.map((m) => (
                        <li key={m.userId} className="flex items-center gap-2 px-2.5 py-1 text-xs">
                          {m.isOwner && <Crown className="h-3.5 w-3.5 shrink-0 text-brand" aria-label={t('devAdmin.teamLinks.owner')} />}
                          <span className="min-w-0 truncate font-semibold text-ink-hi">{m.name ?? t('devAdmin.teamLinks.noName')}</span>
                          <span className="shrink-0 text-ink-low">{m.picked ? t(`devAdmin.teamLinks.pickedRoles.${m.picked}`) : t('devAdmin.teamLinks.otherWay')}</span>
                          {!m.isOwner && (
                            <span className="ml-auto flex shrink-0 gap-1">
                              <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-xs" disabled={viewOpen || busy !== null}
                                onClick={() => setActing({ link: l, member: m, kind: 'owner' })}>
                                <Crown className="h-3 w-3" aria-hidden />{t('devAdmin.teamLinks.makeOwner')}
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-xs" disabled={viewOpen || busy !== null}
                                onClick={() => setActing({ link: l, member: m, kind: 'remove' })}>
                                <UserMinus className="h-3 w-3" aria-hidden />{t('devAdmin.teamLinks.removeSeat')}
                              </Button>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </GamePanel>

      <ConfirmDialog open={revoking !== null} onOpenChange={(o) => { if (!o) setRevoking(null) }}
        title={t('devAdmin.teamLinks.revokeTitle', { name: revoking?.name ?? '' })} description={t('devAdmin.teamLinks.revokeDesc')}
        confirmLabel={t('devAdmin.teamLinks.revoke')} onConfirm={() => { if (revoking) void revoke(revoking); setRevoking(null) }} />
      <ConfirmDialog open={acting !== null} onOpenChange={(o) => { if (!o) setActing(null) }}
        title={acting ? t(acting.kind === 'owner' ? 'devAdmin.teamLinks.makeOwnerTitle' : 'devAdmin.teamLinks.removeSeatTitle', { name: acting.member.name ?? t('devAdmin.teamLinks.noName'), team: acting.link.name }) : ''}
        description={acting ? t(acting.kind === 'owner' ? 'devAdmin.teamLinks.makeOwnerDesc' : 'devAdmin.teamLinks.removeSeatDesc') : ''}
        confirmLabel={acting?.kind === 'owner' ? t('devAdmin.teamLinks.makeOwner') : t('devAdmin.teamLinks.removeSeat')}
        onConfirm={() => { if (acting) void act(acting); setActing(null) }} />
    </div>
  )
}

/** One family of seats (players or staff): its count over the cap, then each role with its seats, « complet » when full. */
function SeatFamily({ title, full, roles, link, usage }: {
  title: string; full: boolean; roles: readonly TeamLinkRole[]; link: TeamLink; usage: ReturnType<typeof teamLinkUsage>
}) {
  const { t } = useTranslation()
  return (
    <div className="rounded-md border border-rule bg-ground/40 px-2.5 py-2">
      <p className={cn('text-xs font-semibold', full ? 'text-grave' : 'text-ink-hi')}>{title}</p>
      <ul className="mt-1 space-y-0.5">
        {roles.map((r) => (
          <li key={r} className="flex items-center justify-between gap-2 text-xs">
            <span className={usage.full[r] ? 'text-ink-low' : 'text-ink'}>{t(`devAdmin.teamLinks.roles.${r}`)}</span>
            <span className="tabular-nums text-ink-low">
              {link.joined[r]}
              {link.pending[r] > 0 && <span className="ml-1">{t('devAdmin.teamLinks.pending', { count: link.pending[r] })}</span>}
              {usage.full[r] && <span className="ml-1.5 font-semibold uppercase text-grave">{t('devAdmin.teamLinks.full')}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
