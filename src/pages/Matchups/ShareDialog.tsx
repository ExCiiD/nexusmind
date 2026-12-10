import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, FileSpreadsheet, KeyRound, Loader2, Trash2, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { CodeTicket } from '@/components/ui/game-controls'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import type { Lane } from '@/lib/matchupBoardCore'
import type { MyShareCode } from '@/lib/matchupShareCore'
import type { Group } from '@/lib/collab'

/**
 * « Partager » (user 10/12: « permettre le partage de fiches matchup avec d'autres utilisateurs »), one board:
 *   - with my group (read-only copy in its « Équipe » tab, members only);
 *   - with any Ascend player by a code (a copy they import into their own boards; 30 days, revocable);
 *   - as a file, CSV (re-importable by any player, in Ascend or a spreadsheet) or PDF (to read / print).
 */
export function ShareDialog({ open, onOpenChange, champion, lane, championName, groups, onExport, exporting }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  champion: string
  lane: Lane
  championName: string
  groups: Group[]
  onExport: (format: 'csv' | 'pdf') => void
  exporting: boolean
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [codes, setCodes] = useState<MyShareCode[]>([])
  const cloud = typeof window.api?.matchupsCodeCreate === 'function'

  useEffect(() => {
    if (!open) { setCode(null); return }
    void window.api?.matchupsCodes?.().then(setCodes).catch(() => setCodes([]))
  }, [open])

  const toGroup = async (groupId: string) => {
    setBusy(groupId)
    const r = await window.api.matchupsShare(groupId, champion, lane).catch(() => 'failed' as const)
    setBusy(null)
    toast({ title: t(r === 'ok' ? 'matchups.share.done' : r === 'empty' ? 'matchups.share.empty' : 'matchups.share.failed'), variant: r === 'failed' ? 'destructive' : 'default' })
  }
  const makeCode = async () => {
    setBusy('code')
    const r = await window.api.matchupsCodeCreate(champion, lane).catch(() => ({ ok: false as const, reason: 'failed' as const }))
    setBusy(null)
    if (r.ok) { setCode(r.code); void window.api.matchupsCodes().then(setCodes).catch(() => {}) }
    else toast({ title: t(`matchups.share.code.${r.reason}`), variant: r.reason === 'empty' ? 'default' : 'destructive' })
  }
  const revoke = async (c: string) => {
    await window.api.matchupsCodeRevoke(c).catch(() => false)
    setCodes((l) => l.filter((x) => x.code !== c))
    if (code === c) setCode(null)
  }
  const copy = (c: string) => { void navigator.clipboard?.writeText(c).then(() => toast({ title: t('matchups.share.code.copied') })).catch(() => {}) }

  const section = 'rounded-lg border border-rule bg-surface/60 p-3'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(720px,92vh)] max-w-xl flex-col gap-3 overflow-y-auto" data-testid="share-dialog">
        <div className="flex items-center gap-2 pr-6">
          <ChampIcon championKey={champion} size={32} />
          <div className="min-w-0">
            <DialogTitle className="t-section">{t('matchups.share.title')}</DialogTitle>
            <DialogDescription className="text-xs text-ink-low">{championName} · {t(`matchups.lanes.${lane}`)}</DialogDescription>
          </div>
        </div>

        {groups.length > 0 && (
          <section className={section}>
            <h4 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink-hi"><Users className="h-4 w-4 text-brand" />{t('matchups.share.teamTitle')}</h4>
            <p className="mb-2 text-xs text-ink-low">{t('matchups.share.hint')}</p>
            <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => (
                <Button key={g.id} size="sm" variant="outline" disabled={busy !== null} onClick={() => void toGroup(g.id)}>
                  {busy === g.id && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{g.name}
                </Button>
              ))}
            </div>
          </section>
        )}

        {cloud && (
          <section className={section} data-testid="share-code">
            <h4 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink-hi"><KeyRound className="h-4 w-4 text-brand" />{t('matchups.share.code.title')}</h4>
            <p className="mb-2 text-xs text-ink-low">{t('matchups.share.code.hint')}</p>
            {code
              ? <CodeTicket code={code} copyLabel={t('matchups.share.code.copy')} onCopy={() => copy(code)} />
              : <Button size="sm" onClick={() => void makeCode()} disabled={busy !== null} data-testid="share-code-create">{busy === 'code' && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t('matchups.share.code.create')}</Button>}
            {codes.length > 0 && (
              <ul className="mt-3 grid gap-1">
                <li className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.share.code.mine')}</li>
                {codes.map((c) => (
                  <li key={c.code} className="flex items-center gap-2 rounded-md bg-raised/40 px-2 py-1 text-xs">
                    <ChampIcon championKey={c.champion} size={18} />
                    <span className="font-mono tracking-wider text-ink-hi">{c.code}</span>
                    <span className="text-ink-low">{t(`matchups.lanes.${c.lane}`)} · {t('matchups.share.code.until', { date: fmtDate(c.expiresAt) })}</span>
                    <Button size="icon" variant="ghost" className="ml-auto h-6 w-6" title={t('matchups.share.code.revoke')} aria-label={t('matchups.share.code.revoke')} onClick={() => void revoke(c.code)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className={section}>
          <h4 className="mb-1 text-sm font-semibold text-ink-hi">{t('matchups.share.fileTitle')}</h4>
          <p className="mb-2 text-xs text-ink-low">{t('matchups.share.fileHint')}</p>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" disabled={exporting} onClick={() => onExport('csv')}><FileSpreadsheet className="mr-1 h-4 w-4" />CSV</Button>
            <Button size="sm" variant="outline" disabled={exporting} onClick={() => onExport('pdf')}><FileDown className="mr-1 h-4 w-4" />PDF</Button>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  )
}
