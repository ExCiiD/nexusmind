import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Copy, Link2, Loader2, UserPlus } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { inviteLinkStatus, type AccessInvite, type AccessInviteLink } from '@/lib/accessCore'

/** Format shown to people: ABCD-EFGH-JKMN (the server accepts it with or without dashes). */
export function formatInviteCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code
}

function inviteStatus(i: AccessInvite): 'revoked' | 'used' | 'expired' | 'active' {
  if (i.revoked) return 'revoked'
  if (i.uses >= i.maxUses) return 'used'
  if (new Date(i.expiresAt).getTime() <= Date.now()) return 'expired'
  return 'active'
}

/**
 * Admins only (rows in public.app_admins): invite people to Ascend.
 * Rendered on the desktop (Settings) and the web app (Account); hidden for
 * everyone else.
 */
export function AccessInvitesCard({ webUrl }: { webUrl?: string }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [admin, setAdmin] = useState(false)
  const [invites, setInvites] = useState<AccessInvite[]>([])
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [links, setLinks] = useState<AccessInviteLink[]>([])
  const [linkBusy, setLinkBusy] = useState(false)
  // Cyber AR2: codes and links need the second factor, which only the desktop app can set up (cloudOpenWeb is desktop only).
  const webOnly = !window.api.cloudOpenWeb

  const refresh = useCallback(async () => {
    const isAdmin = await window.api.accessIsAdmin().catch(() => false)
    setAdmin(isAdmin)
    if (isAdmin) {
      // 10/12/2026 (DECISIONS): revoked invitations are no longer shown (server cleanup: pending migration).
      setInvites((await window.api.accessListInvites().catch(() => [])).filter((i) => !i.revoked))
      // The used links of the former team packs (withdrawn 11/12) are not listed here.
      setLinks(((await window.api.accessListInviteLinks?.().catch(() => [])) ?? []).filter((l) => !l.revoked && !l.packId))
    }
  }, [])

  useEffect(() => { refresh().catch(() => {}) }, [refresh])
  if (!admin) return null

  const copy = async (code: string) => {
    const text = webUrl
      ? t('access.copyText', { code: formatInviteCode(code), url: `${webUrl}/#invite=${code}` })
      : formatInviteCode(code)
    await navigator.clipboard.writeText(text).catch(() => {})
    toast({ title: t('access.copied'), variant: 'gold' })
  }

  const create = async () => {
    setBusy(true)
    try {
      const code = await window.api.accessCreateInvite({ email: email.trim() || null, note: note.trim() || null, days: 14, maxUses: 1 })
      setEmail('')
      setNote('')
      await copy(code)
      await refresh()
    } catch (err) {
      const msg = (err as Error).message
      toast({ title: /MFA_REQUIRED/.test(msg) ? t('access.mfaRequired') : t('cloud.errors.title'), description: /MFA_REQUIRED/.test(msg) ? undefined : msg, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  /** 02/12/2026: a single-use link (« Générer un lien »): the player only creates an account, no code to type. */
  const createLink = async () => {
    setLinkBusy(true)
    try {
      const url = await window.api.accessCreateInviteLink?.({ note: note.trim() || null })
      if (!url) return
      await navigator.clipboard.writeText(url).catch(() => {})
      setNote('')
      toast({ title: t('access.link.copied'), description: t('access.link.copiedDesc'), variant: 'gold' })
      await refresh()
    } catch (err) {
      const msg = (err as Error).message
      const known = /INVITE_LINK_QUOTA|MFA_REQUIRED/.test(msg)
      toast({ title: /MFA_REQUIRED/.test(msg) ? t('access.mfaRequired') : /INVITE_LINK_QUOTA/.test(msg) ? t('access.link.quota') : t('cloud.errors.title'), description: known ? undefined : msg, variant: 'destructive' })
    } finally {
      setLinkBusy(false)
    }
  }

  const revokeLink = async (id: string) => {
    await window.api.accessRevokeInviteLink?.(id).catch(() => {})
    await refresh()
  }

  const revoke = async (code: string) => {
    await window.api.accessRevokeInvite(code).catch(() => {})
    await refresh()
  }

  return (
    <Card data-testid="access-invites">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlus className="h-5 w-5 text-hextech-gold" />
          {t('access.title')}
        </CardTitle>
        <CardDescription>{t('access.desc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Audit 10/12: the two fields on their own row (the buttons beside them squeezed them to ~80 px). */}
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!busy && !webOnly) create() }}>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="invite-email">{t('access.emailLabel')}</Label>
            <Input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('access.emailPlaceholder')} />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="invite-note">{t('access.noteLabel')}</Label>
            <Input id="invite-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('access.notePlaceholder')} />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy || webOnly} className="gap-2">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              {t('access.create')}
            </Button>
            {window.api.accessCreateInviteLink && (
              <Button type="button" variant="outline" disabled={linkBusy || webOnly} className="gap-2" onClick={() => { void createLink() }}>
                {linkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                {t('access.link.create')}
              </Button>
            )}
          </div>
        </form>
        {webOnly && <p className="text-xs font-semibold text-hextech-gold" data-testid="access-desktop-only">{t('access.desktopOnly')}</p>}
        <p className="text-xs text-hextech-text-dim">{t('access.rules')}</p>
        {window.api.accessCreateInviteLink && <p className="text-xs text-hextech-text-dim">{t('access.link.rules')}</p>}

        {links.length > 0 && (
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-hextech-text-dim">{t('access.link.mine')}</h4>
            <ul className="divide-y divide-hextech-border-dim rounded-lg border border-hextech-border-dim">
              {links.map((l) => {
                const st = inviteLinkStatus(l)
                return (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="text-hextech-text-bright">{t(`access.link.status.${st}`)}{l.note ? ` · ${l.note}` : ''}</div>
                      <div className="truncate text-xs text-hextech-text-dim">
                        {t('access.link.created', { date: new Date(l.createdAt).toLocaleDateString(i18n.language) })}
                        {' · '}{st === 'used' && l.usedAt
                          ? t('access.link.usedOn', { date: new Date(l.usedAt).toLocaleDateString(i18n.language) })
                          : t('access.expires', { date: new Date(l.expiresAt).toLocaleDateString(i18n.language) })}
                      </div>
                    </div>
                    {st === 'active' && (
                      <Button variant="ghost" size="sm" className="gap-1" onClick={() => { void revokeLink(l.id) }} aria-label={t('access.link.revoke')}>
                        <Ban className="h-3.5 w-3.5" />{t('access.link.revoke')}
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {invites.length > 0 && (
          <ul className="divide-y divide-hextech-border-dim rounded-lg border border-hextech-border-dim">
            {invites.map((i) => {
              const st = inviteStatus(i)
              return (
                <li key={i.code} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-mono tracking-wider text-hextech-text-bright">{formatInviteCode(i.code)}</div>
                    <div className="truncate text-xs text-hextech-text-dim">
                      {t(`access.status.${st}`)} · {i.email ?? t('access.anyEmail')}
                      {i.note ? ` · ${i.note}` : ''} · {t('access.expires', { date: new Date(i.expiresAt).toLocaleDateString(i18n.language) })}
                    </div>
                  </div>
                  {st === 'active' && (
                    <div className="flex gap-1">
                      <Button variant="outline" size="sm" className="gap-1" onClick={() => copy(i.code)}>
                        <Copy className="h-3.5 w-3.5" />{t('access.copy')}
                      </Button>
                      <Button variant="ghost" size="sm" className="gap-1" onClick={() => revoke(i.code)} aria-label={t('access.revoke')}>
                        <Ban className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
