import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Inbox } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import type { TournamentBundle } from '@/lib/tournaments'
import type { ImportedBracket } from '@/lib/bracketImportCore'
import { payloadBracket } from '@/lib/bracketDeepLinkCore'
import { mergeParsed, parseTokens } from '@/lib/bracketTextCore'
import { sortTournaments } from '@/lib/tournamentView'
import { BracketReviewDialog } from './BracketReviewDialog'
import { TournamentSelect } from './TournamentSelect'
import { clearIncomingBracket, useIncomingBrackets } from './bracketIncoming'
import { importErrorKey, writeImport } from './TournamentImportField'

/**
 * 06/12 (Import de brackets sans payer): the pages the browser extension sent, at the top of Management › Tournois,
 * joined into one bracket (each group, round or bracket page of Toornament adds to it; « phases de poules » included).
 * The staff picks the tournament it belongs to (or a new one), checks it on the confirmation screen, then it is
 * written (an existing tournament) or handed to the setup dialog (a new one). « Ignorer » drops it. Only the
 * tournaments' managers can import; the others are told so.
 */
export function IncomingBracketBanner({ group, bundle, canManage, onNewTournament }: {
  group: Group
  bundle: TournamentBundle
  canManage: boolean
  /** A new tournament from this bracket: the setup dialog, with the bracket already confirmed. */
  onNewTournament: (imp: ImportedBracket, our: string | null) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const pages = useIncomingBrackets()
  const incoming = pages[pages.length - 1] ?? null
  const parsed = useMemo(() => (pages.length ? mergeParsed(pages.map((p) => payloadBracket(p, parseTokens))) : null), [pages])
  const { active } = useMemo(() => sortTournaments(bundle.tournaments), [bundle])
  const [target, setTarget] = useState<string>('')
  const [reviewing, setReviewing] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!incoming) return null

  let host = ''
  try { host = new URL(incoming.url).hostname } catch { /* validated https: always parses */ }
  // Cyber DL1: the site and address come from the link itself (any page can build one): said as « indicated », not verified.
  const source = t('tournament.incoming.claimed', { host: host || '?' })
  // Audit v2: nothing is picked for the staff (a bracket of another tournament once landed in the ongoing league).
  const tid = target || null
  const known = !tid || tid === 'new' ? [] : bundle.teams.filter((x) => x.tournamentId === tid).map((x) => x.name)

  const confirm = async (imp: ImportedBracket, our: string | null) => {
    if (!tid) return
    if (tid === 'new') { clearIncomingBracket(); onNewTournament({ ...imp, name: imp.name || (incoming.title ?? '').slice(0, 80) }, our); return }
    setBusy(true)
    try {
      const res = await writeImport(group, tid, imp, our)
      toast({ title: t('tournament.import.written', { teams: res.teams, matches: res.matches }), variant: 'gold' })
      if (res.skipped) toast({ title: t('tournament.import.skipped', { count: res.skipped }) })
      clearIncomingBracket()
    } catch (err) { toast({ title: t(importErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-brand/60 bg-brand/[0.06] px-3 py-2" data-testid="incoming-bracket">
      <Inbox className="h-4 w-4 shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink-hi">{t('tournament.incoming.title', { source })}</p>
        <p className="truncate text-[11px] text-ink-low">{incoming.title ? `${incoming.title} · ` : ''}{pages.length > 1 ? `${t('tournament.review.pages', { count: pages.length })} · ` : ''}{t(canManage ? 'tournament.incoming.hint' : 'tournament.incoming.staffOnly')}</p>
      </div>
      {canManage && (
        <>
          <TournamentSelect value={tid} onChange={(v) => setTarget(v ?? '')} ariaLabel={t('tournament.incoming.target')} placeholder={t('tournament.incoming.pickTarget')} className="w-56" testId="incoming-target"
            options={[...active.map((x) => ({ value: x.id, label: x.name })), { value: 'new', label: t('tournament.fields.newTournament') }]} />
          <Button size="sm" className="h-8 text-xs" disabled={busy || !tid} onClick={() => setReviewing(true)} data-testid="incoming-review">{t('tournament.incoming.review')}</Button>
        </>
      )}
      <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={clearIncomingBracket}>{t('tournament.incoming.ignore')}</Button>
      <BracketReviewDialog open={reviewing} onOpenChange={setReviewing} bracket={parsed} source={source} knownTeams={known} groupName={group.name} pages={pages.length}
        onConfirm={(imp, our) => { void confirm(imp, our) }} />
    </div>
  )
}
