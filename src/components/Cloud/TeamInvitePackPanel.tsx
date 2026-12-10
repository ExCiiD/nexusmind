import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Ban, Copy, Loader2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GamePanel } from '@/components/ui/game-controls'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { TEAM_PACK_SIZE, type TeamInvitePack, type TeamInvitePackSummary } from '@/lib/accessCore'

const ERRORS: Record<string, string> = {
  TEAM_PACK_RATE_LIMITED: 'access.team.errors.rate',
  INVITE_LINK_QUOTA: 'access.team.errors.quota',
  TOO_MANY_GROUPS: 'access.team.errors.groups',
  INVALID_NAME: 'access.team.errors.name',
}

/**
 * 10/12/2026 · the team link generator (app admins, inside « Inviter sur Ascend »): one action creates a team group I
 * own and 7 single-use links; whoever creates an account with one joins that group as a player (8 people with me).
 * The links are shown once, here, until the card is left; the server keeps only their hash.
 */
export function TeamInvitePackPanel({ onChanged }: { onChanged?: () => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<TeamInvitePack | null>(null)
  const [packs, setPacks] = useState<TeamInvitePackSummary[]>([])
  const [confirm, setConfirm] = useState<TeamInvitePackSummary | null>(null)

  const load = useCallback(async () => {
    setPacks((await window.api.accessListTeamPacks?.().catch(() => [])) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  if (!window.api.accessCreateTeamPack) return null

  const copy = async (text: string, title: string) => {
    await navigator.clipboard.writeText(text).catch(() => {})
    toast({ title, variant: 'gold' })
  }

  const generate = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      const pack = await window.api.accessCreateTeamPack!({ groupName: name.trim() })
      setFresh(pack)
      setName('')
      await copy(pack.links.join('\n'), t('access.team.copiedAll'))
      await load()
      onChanged?.()
    } catch (err) {
      const code = (err as Error).message
      const key = Object.keys(ERRORS).find((k) => code.includes(k))
      toast({ title: t(key ? ERRORS[key] : 'cloud.errors.title'), description: key ? undefined : code, variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (id: string) => {
    await window.api.accessRevokeTeamPack?.(id).catch(() => {})
    if (fresh?.packId === id) setFresh(null)
    await load()
    onChanged?.()
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language)

  return (
    <GamePanel title={t('access.team.title', { count: TEAM_PACK_SIZE })} icon={<Users className="h-4 w-4" />} className="space-y-3">
      <p className="text-xs text-ink-low">{t('access.team.desc', { count: TEAM_PACK_SIZE })}</p>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void generate() }}>
        <Input aria-label={t('access.team.nameLabel')} placeholder={t('access.team.namePlaceholder')} maxLength={80}
          value={name} onChange={(e) => setName(e.target.value)} className="min-w-[12rem] flex-1" />
        <Button type="submit" disabled={busy || !name.trim()} className="gap-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
          {t('access.team.create', { count: TEAM_PACK_SIZE })}
        </Button>
      </form>
      <p className="text-xs text-ink-low">{t('access.team.rules')}</p>

      {fresh && (
        <div className="space-y-1.5 rounded-lg border border-brand/50 bg-brand/5 p-3" data-testid="team-pack-fresh">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink-hi">{t('access.team.freshTitle', { date: date(fresh.expiresAt) })}</p>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => { void copy(fresh.links.join('\n'), t('access.team.copiedAll')) }}>
              <Copy className="h-3.5 w-3.5" />{t('access.team.copyAll')}
            </Button>
          </div>
          <p className="text-xs text-ink-low">{t('access.team.freshHint')}</p>
          <ol className="grid gap-1 sm:grid-cols-2">
            {fresh.links.map((l, i) => (
              <li key={l} className="flex min-w-0 items-center gap-1.5 rounded border border-rule bg-ground/40 px-2 py-1 text-xs sm:[&:last-child:nth-child(odd)]:col-span-2">
                <span className="shrink-0 font-semibold tabular-nums text-ink-low">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-ink-hi" title={l}>{l}</span>
                <button type="button" className="shrink-0 rounded p-0.5 text-ink-low hover:text-ink-hi" aria-label={t('access.team.copyOne', { n: i + 1 })}
                  onClick={() => { void copy(l, t('access.team.copiedOne', { n: i + 1 })) }}>
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {packs.length > 0 && (
        <ul className="divide-y divide-rule rounded-lg border border-rule" aria-label={t('access.team.mine')}>
          {packs.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate text-ink-hi">{p.groupName ?? t('access.team.deletedGroup')}</div>
                <div className="truncate text-xs text-ink-low">
                  {t('access.team.joined', { joined: p.joined, count: TEAM_PACK_SIZE })}
                  {' · '}{p.pending > 0 ? t('access.team.pending', { count: p.pending, date: date(p.expiresAt) }) : t('access.team.noPending')}
                </div>
              </div>
              {p.pending > 0 && (
                <Button variant="ghost" size="sm" className="gap-1" onClick={() => setConfirm(p)}>
                  <Ban className="h-3.5 w-3.5" />{t('access.team.revoke')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Audit 10/12: revoking a pack's links can't be undone, so it is confirmed first. */}
      <ConfirmDialog open={confirm != null} onOpenChange={(o) => { if (!o) setConfirm(null) }}
        title={t('access.team.revokeTitle', { name: confirm?.groupName ?? t('access.team.deletedGroup') })}
        description={t('access.team.revokeDesc', { count: confirm?.pending ?? 0 })}
        confirmLabel={t('access.team.revoke')}
        onConfirm={() => { if (confirm) void revoke(confirm.id) }} />
    </GamePanel>
  )
}
