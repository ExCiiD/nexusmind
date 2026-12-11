import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Inbox, Loader2, MailCheck, RotateCcw, ShieldAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GamePanel } from '@/components/ui/game-controls'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { useToast } from '@/hooks/useToast'
import { useDevAdminStore } from '@/lib/devadminStore'
import { ACCESS_REQUEST_STATUSES, canInvite, type AccessRequest, type AccessRequestList, type AccessRequestStatus } from '@/lib/accessRequestsCore'
import { cn } from '@/lib/utils'

const errorKey = (err: unknown): string => {
  const m = (err as Error)?.message ?? ''
  for (const code of ['INVITE_LINK_QUOTA', 'ACCESS_REQUESTS_NOT_DEPLOYED', 'DEVADMIN_READ_ONLY', 'INVALID_STATUS', 'NOT_FOUND', 'FORBIDDEN']) {
    if (m.includes(code)) return `devAdmin.accessRequests.errors.${code}`
  }
  return 'devAdmin.accessRequests.errors.failed'
}

const STATUS_TONE: Record<AccessRequestStatus, string> = { new: 'text-brand', invited: 'text-win', declined: 'text-ink-low', spam: 'text-grave' }

/**
 * 11/12/2026 (DECISIONS 11/12): the beta requests the site form stores, handled in the app. The list is a read (it works
 * inside a DevAdmin view), the actions are REAL admin writes: with a view open the server refuses them and the buttons
 * are off, as in « Liens d'équipe ». Nothing is sent to the person: « Inviter » makes one single-use link, shown once and
 * copied, to send by the contact they gave. The bot's Discord post is not touched by a status change.
 */
export function AccessRequestsTab() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const viewOpen = useDevAdminStore((s) => s.session !== null)
  const [filter, setFilter] = useState<AccessRequestStatus>('new')
  const [data, setData] = useState<AccessRequestList | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [fresh, setFresh] = useState<{ id: string; riotId: string; url: string } | null>(null)

  const load = useCallback(async (status: AccessRequestStatus) => {
    try { setData(await window.api.devAdminAccessRequests?.(status) ?? { rows: [], counts: { new: 0, invited: 0, declined: 0, spam: 0 } }) }
    catch (err) { setData({ rows: [], counts: { new: 0, invited: 0, declined: 0, spam: 0 } }); toast({ title: t(errorKey(err)), variant: 'destructive' }) }
  }, [t, toast])
  useEffect(() => { void load(filter) }, [filter, load])

  const copy = async (text: string, what: 'link' | 'text') => {
    await navigator.clipboard.writeText(text).catch(() => {})
    toast({ title: t(what === 'link' ? 'devAdmin.accessRequests.linkCopied' : 'devAdmin.accessRequests.copied'), variant: 'gold' })
  }
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    try { await fn(); await load(filter) } catch (err) { toast({ title: t(errorKey(err)), variant: 'destructive' }) } finally { setBusy(null) }
  }
  const setStatus = (r: AccessRequest, status: AccessRequestStatus) => run(r.id, async () => {
    await window.api.devAdminAccessRequestStatus!(r.id, status)
    if (fresh?.id === r.id) setFresh(null)
  })
  const invite = (r: AccessRequest) => run(r.id, async () => {
    const url = await window.api.devAdminAccessRequestInvite!(r.id)
    setFresh({ id: r.id, riotId: r.riotId, url })
    await copy(url, 'link')
  })

  const stamp = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })
  const rows = data?.rows ?? []

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <FramedTabs role="radiogroup" label={t('devAdmin.accessRequests.filter')} value={filter} onChange={setFilter} testId="access-requests-filter"
          items={ACCESS_REQUEST_STATUSES.map((s) => ({
            id: s, label: t(`devAdmin.accessRequests.status.${s}`),
            trail: <span className="tabular-nums text-ink-low">{data?.counts[s] ?? 0}</span>,
          }))} />
        <p className="min-w-0 flex-1 text-xs text-ink-low">{t('devAdmin.accessRequests.rule')}</p>
      </div>
      {viewOpen && <p className="shrink-0 text-xs text-grave">{t('devAdmin.accessRequests.viewOpen')}</p>}
      {fresh && (
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-brand/50 bg-brand/5 px-3 py-2" data-testid="access-request-fresh">
          <span className="shrink-0 text-xs font-semibold text-ink-hi">{t('devAdmin.accessRequests.freshTitle', { name: fresh.riotId })}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-hi" title={fresh.url}>{fresh.url}</span>
          <Button size="sm" variant="outline" className="shrink-0 gap-1" onClick={() => { void copy(fresh.url, 'link') }}>
            <Copy className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.accessRequests.copyLink')}
          </Button>
          <p className="basis-full text-xs text-ink-low">{t('devAdmin.accessRequests.once')}</p>
        </div>
      )}
      <GamePanel title={t('devAdmin.accessRequests.listTitle', { count: rows.length })} icon={<Inbox className="h-4 w-4" />} className="flex min-h-0 flex-1 flex-col gap-2">
        {data === null ? (
          <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-ink-low" data-testid="access-requests-empty">{t(`devAdmin.accessRequests.empty.${filter}`)}</p>
        ) : (
          <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1" data-testid="access-requests">
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-rule px-3 py-2.5 xl:grid-cols-[minmax(0,12rem)_minmax(0,14rem)_minmax(0,1fr)_auto] xl:items-start" data-testid="access-request-row">
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-semibold text-ink-hi" title={r.riotId}>{r.riotId}</p>
                  <p className="text-xs text-ink-low">{r.region.toUpperCase()} · {t(`devAdmin.accessRequests.mainRole.${r.mainRole}`, { defaultValue: r.mainRole })} · {r.lang.toUpperCase()}</p>
                  <p className="text-xs text-ink-low">{stamp(r.createdAt)}</p>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs text-ink-low">{t(`devAdmin.accessRequests.contactKind.${r.contactKind}`)}</p>
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="min-w-0 truncate text-sm text-ink-hi" title={r.contact}>{r.contact}</span>
                    <Button size="sm" variant="ghost" className="h-6 shrink-0 px-1.5" aria-label={t('devAdmin.accessRequests.copyContact')} title={t('devAdmin.accessRequests.copyContact')}
                      onClick={() => { void copy(r.contact, 'text') }}>
                      <Copy className="h-3 w-3" aria-hidden />
                    </Button>
                  </div>
                  <p className={cn('text-xs font-semibold', STATUS_TONE[r.status])}>
                    {t(`devAdmin.accessRequests.status.${r.status}`)}{r.handledAt && r.status !== 'new' ? ` · ${stamp(r.handledAt)}` : ''}
                  </p>
                </div>
                <p className={cn('col-span-2 min-w-0 whitespace-pre-wrap break-words text-sm xl:col-span-1', r.message ? 'text-ink' : 'text-ink-low')} data-testid="access-request-message">
                  {r.message ?? t('devAdmin.accessRequests.noMessage')}
                </p>
                <div className="col-span-2 flex flex-wrap gap-1.5 xl:col-span-1 xl:flex-nowrap xl:justify-end">
                  {canInvite(r.status) && (
                    <Button size="sm" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => { void invite(r) }} data-testid="access-request-invite">
                      {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <MailCheck className="h-3.5 w-3.5" aria-hidden />}
                      {t(r.status === 'invited' ? 'devAdmin.accessRequests.inviteAgain' : 'devAdmin.accessRequests.invite')}
                    </Button>
                  )}
                  {r.status !== 'declined' && (
                    <Button size="sm" variant="outline" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => { void setStatus(r, 'declined') }}>
                      <X className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.accessRequests.decline')}
                    </Button>
                  )}
                  {r.status !== 'spam' && (
                    <Button size="sm" variant="ghost" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => { void setStatus(r, 'spam') }}>
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.accessRequests.spam')}
                    </Button>
                  )}
                  {r.status !== 'new' && (
                    <Button size="sm" variant="ghost" className="gap-1" disabled={viewOpen || busy !== null} onClick={() => { void setStatus(r, 'new') }}>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden />{t('devAdmin.accessRequests.reopen')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </GamePanel>
    </div>
  )
}
