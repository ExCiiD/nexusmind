import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import type { Tournament } from '@/lib/tournaments'
import {
  applyImport, fetchImport, fillRosters, parseImportLink, planImport, readImportSource, type BracketGet, type ImportedBracket, type ImportLink,
} from '@/lib/bracketImportCore'
import { invalidateTournaments } from './useTournaments'
import { BracketReviewDialog } from './BracketReviewDialog'
import { parseText, type ParsedBracket } from '@/lib/bracketTextCore'
import { Segment } from './TournamentIdentity'
import { TournamentSelect } from './TournamentSelect'
import { useCancellableLoad } from '@/hooks/useCancellableLoad'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'

const PROVIDER_NAME = { leamateur: 'Leamateur', toornament: 'Toornament' } as const

/** The proxy GET of this build (desktop IPC or web), or null when it has none. */
const bracketGet = (): BracketGet | null => {
  const api = window.api as { tournamentImportGet?: BracketGet }
  return typeof api.tournamentImportGet === 'function' ? (p, r) => api.tournamentImportGet!(p, r ?? null) : null
}

/** The import errors the screens tell apart. */
export const importErrorKey = (err: unknown) => {
  const msg = (err as Error)?.message ?? ''
  for (const code of ['LOGIN_REQUIRED', 'NOT_CONFIGURED', 'NOT_FOUND', 'IMPORT_RATE_LIMITED', 'IMPORT_INVALID', 'IMPORT_UNSUPPORTED']) if (msg.includes(code)) return `tournament.import.errors.${code}`
  return 'tournament.import.errors.IMPORT_FAILED'
}

/**
 * Writes an import into a saved tournament: re-reads the tournament's teams and matches (so nothing is created twice),
 * plans (bracketImportCore.planImport) and writes. Returns what was written.
 */
export async function writeImport(group: Group, tournamentId: string, imp: ImportedBracket, ourTeamKey: string | null) {
  const fresh = await window.api.tournamentsList(group.id)
  const teams = fresh?.teams.filter((x) => x.tournamentId === tournamentId) ?? []
  const plan = planImport({
    teams, matches: fresh?.matches.filter((x) => x.tournamentId === tournamentId) ?? [], others: fresh?.otherMatches.filter((x) => x.tournamentId === tournamentId) ?? [],
  }, imp, ourTeamKey)
  const res = await applyImport(window.api, tournamentId, plan, teams, imp)
  invalidateTournaments(group.id)
  return res
}

/**
 * Tournois v2 phase 2 (docs/notes/IMPORT_BRACKET_05-12.md): « Importer depuis un lien » in the setup dialog. A
 * Leamateur or Toornament link is read through the Worker (read only); the staff picks the division (Leamateur) and our
 * team, then « Utiliser » fills the dialog; the teams and matches are written when the tournament is saved. On a
 * tournament already imported, « Actualiser » reads the source again and adds or updates (never deletes, never
 * overwrites a result given by the staff).
 */
export function TournamentImportField({ group, editing, knownTeams = [], onUse }: {
  group: Group
  editing: Tournament | null
  /** The tournament's teams: the confirmation screen proposes them and keeps their spelling. */
  knownTeams?: readonly string[]
  /** « Utiliser »: the dialog takes the settings, and writes the rest on save. */
  onUse: (imp: ImportedBracket, ourTeamKey: string | null) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const get = bracketGet()
  const stored = editing ? readImportSource(editing.importSource) : null
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  // 10/12 « chargement infini »: the provider read of « Actualiser » is cancellable and given up after a stall
  // (useCancellableLoad); cancelled → nothing is written.
  const refreshLoad = useCancellableLoad()
  const [imp, setImp] = useState<ImportedBracket | null>(null)
  const [our, setOur] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // 06/12 (Import de brackets sans payer): the page's text, copied and pasted, checked on the confirmation screen.
  const [mode, setMode] = useState<'link' | 'text'>(get ? 'link' : 'text')
  const [text, setText] = useState('')
  const [review, setReview] = useState<ParsedBracket | null>(null)
  useEffect(() => { setLink(''); setImp(null); setOur(null); setError(null); setText(''); setReview(null) }, [editing?.id])
  // Another team picked as ours: the rosters of its own path (the others' are dropped).
  useEffect(() => {
    if (!imp || imp.rostersFor === undefined || imp.rostersFor === our) return
    let live = true
    setBusy(true)
    fillRosters(get, imp, our).then((b) => { if (live) setImp(b) }).catch(() => {}).finally(() => { if (live) setBusy(false) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refills only when the picked team changes
  }, [our])
  const analyse = () => {
    const p = parseText(text, knownTeams)
    if (!p.sections.length && !p.pools?.length) { setError(t('tournament.review.nothing')); return }
    setError(null)
    setReview(p)
  }
  const reviewDialog = (
    <BracketReviewDialog open={!!review} onOpenChange={(o) => { if (!o) setReview(null) }} bracket={review} source={t('tournament.review.fromText')}
      knownTeams={knownTeams} groupName={group.name} onConfirm={(b, key) => { onUse(b, key); setText('') }} />
  )
  if (!get && mode === 'link') return null

  const parsed: ImportLink | null = link.trim() ? parseImportLink(link) : null
  const read = async (division?: string | null) => {
    if (!parsed || !get) return
    setBusy(true); setError(null)
    try {
      // DECISIONS 06/12: rosters only for the teams ours can still meet (the one already picked, else the guessed one).
      const keep = our && imp?.teams.some((x) => x.key === our) ? our : undefined
      const b = await fetchImport(get, parsed, { divisionId: division ?? null, ...(keep ? { ourTeamKey: keep } : { groupName: group.name }) })
      setImp(b)
      setOur(b.rostersFor ?? null)
    } catch (err) { setImp(null); setError(t(importErrorKey(err))) }
    finally { setBusy(false) }
  }
  const refresh = async () => {
    if (!stored || !editing || !get) return
    setBusy(true); setError(null)
    try {
      const b = await refreshLoad.run(() => fetchImport(get, stored.link, { divisionId: stored.divisionId, ourTeamKey: stored.ourTeamKey }))
      if (b === undefined) return
      const res = await writeImport(group, editing.id, b, stored.ourTeamKey)
      toast({ title: t('tournament.import.refreshed', { teams: res.teams, matches: res.matches }), variant: 'gold' })
      if (b.rostersMissing) toast({ title: t('tournament.import.rostersMissing', { count: b.rostersMissing }) })
      if (res.skipped) toast({ title: t('tournament.import.skipped', { count: res.skipped }) })
    } catch (err) { setError(t(importErrorKey(err))) }
    finally { setBusy(false) }
  }

  return (
    <section className="mb-3 rounded-md border border-hextech-border-dim p-2" data-testid="tournament-import">
      <div className="mb-1 flex items-center justify-between gap-2">
        <label htmlFor={mode === 'link' ? 'ts-import' : 'ts-import-text'} className="text-xs font-semibold text-hextech-text">{t('tournament.import.title')}</label>
        {!stored && get && (
          <Segment value={mode} onChange={(v) => { setMode(v); setError(null) }} label={t('tournament.import.title')} className="[&>button]:px-2 [&>button]:py-0.5 [&>button]:text-[11px]"
            options={[{ id: 'link', label: t('tournament.import.modeLink') }, { id: 'text', label: t('tournament.import.modeText') }]} />
        )}
        {stored && (
          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={busy} onClick={() => { void refresh() }}>
            {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCw className="h-3 w-3" aria-hidden />}
            {t('tournament.import.refresh', { provider: PROVIDER_NAME[stored.link.provider] })}
          </Button>
        )}
        <CancelLoadButton busy={refreshLoad.busy} onCancel={refreshLoad.cancel} />
      </div>
      {mode === 'text' && !stored && (
        <div className="space-y-1.5">
          <textarea id="ts-import-text" value={text} onChange={(e) => { setText(e.target.value.slice(0, 50_000)); setError(null) }} rows={3} spellCheck={false}
            placeholder={t('tournament.import.textPlaceholder')} data-testid="tournament-import-text"
            className="w-full resize-none rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 py-1.5 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-hextech-text-dim">{t('tournament.import.textHint')}</span>
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!text.trim()} onClick={analyse} data-testid="tournament-import-analyse">{t('tournament.import.analyse')}</Button>
          </div>
        </div>
      )}
      {mode === 'link' && !stored && (
        <div className="flex gap-1.5">
          <input id="ts-import" value={link} onChange={(e) => { setLink(e.target.value); setImp(null); setError(null) }} placeholder={t('tournament.import.placeholder')}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void read() } }} autoComplete="off" spellCheck={false}
            className="h-8 min-w-0 flex-1 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
          <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" disabled={!parsed || busy} onClick={() => { void read() }}>
            {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Download className="h-3 w-3" aria-hidden />}{t('tournament.import.read')}
          </Button>
        </div>
      )}
      {mode === 'link' && link.trim() && !parsed && <p className="mt-1 text-[11px] text-hextech-red">{t('tournament.import.badLink')}</p>}
      {error && <p role="alert" className="mt-1 text-[11px] text-hextech-red">{error}</p>}
      {mode === 'link' && !stored && !imp && !error && !link.trim() && <p className="mt-1 text-[11px] text-hextech-text-dim">{t('tournament.import.hint')}</p>}
      {stored && !error && <p className="text-[11px] text-hextech-text-dim">{t('tournament.import.storedHint', { provider: PROVIDER_NAME[stored.link.provider] })}</p>}
      {mode === 'link' && imp && (
        <div className="mt-2 space-y-1.5" data-testid="tournament-import-preview">
          <p className="truncate text-xs text-hextech-text-bright"><b>{imp.name}</b> <span className="text-hextech-text-dim">· {t('tournament.import.summary', { teams: imp.teams.length, matches: imp.matches.length })}</span></p>
          {/* Cyber TV5: rosters the proxy's per-minute limit left unread are said, never silently empty. */}
          {imp.rostersMissing > 0 && <p role="status" className="text-[11px] text-hextech-gold" data-testid="tournament-import-missing">{t('tournament.import.rostersMissing', { count: imp.rostersMissing })}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            {imp.divisions.length > 1 && (
              <TournamentSelect value={imp.divisionId} onChange={(v) => { if (v) void read(v) }} ariaLabel={t('tournament.import.division')} disabled={busy} className="w-40"
                options={imp.divisions.map((d) => ({ value: d.id, label: d.name }))} />
            )}
            <TournamentSelect value={our} onChange={setOur} ariaLabel={t('tournament.import.ourTeam')} noneLabel={t('tournament.import.ourTeamNone')} className="min-w-[220px] flex-1"
              options={imp.teams.map((x) => ({ value: x.key, label: x.name }))} />
            <Button size="sm" className="h-8 text-xs" onClick={() => onUse(imp, our)} data-testid="tournament-import-use">{t('tournament.import.use')}</Button>
          </div>
        </div>
      )}
      {reviewDialog}
    </section>
  )
}
