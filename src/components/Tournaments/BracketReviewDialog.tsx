import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  bracketToImport, localizeRoundTitle as localizeTitle, matchKnown, normName, withCanonicalNames, type ParsedBracket, type ParsedEntry, type ParsedPool, type ParsedRound,
  type SectionKind,
} from '@/lib/bracketTextCore'
import { guessOurTeam, type ImportedBracket } from '@/lib/bracketImportCore'
import { TournamentSelect } from './TournamentSelect'

const KINDS: SectionKind[] = ['single', 'upper', 'lower', 'grand_final']
/** The engine's name for a pool whose page does not say which one is shown (a tab bar alone). */
const UNNAMED_POOL = 'Poule'

const localizeTitles = (d: ParsedBracket, t: (k: string, o?: Record<string, unknown>) => string): ParsedBracket => ({
  ...d,
  sections: d.sections.map((s) => ({ ...s, rounds: s.rounds.map((r) => ({ ...r, title: localizeTitle(r.title, t) })) })),
  ...(d.pools ? { pools: d.pools.map((p) => ({ ...p, rounds: p.rounds.map((r) => ({ ...r, title: localizeTitle(r.title, t) })) })) } : {}),
})

/** Where a round lives: a pool's rounds or a bracket section's. */
type At = { pool: boolean; i: number }
const roundsAt = (d: ParsedBracket, at: At): ParsedRound[] => (at.pool ? d.pools![at.i].rounds : d.sections[at.i].rounds)
const teamsOf = (d: ParsedBracket) => [
  ...(d.pools ?? []).flatMap((p) => [...p.standings.map((s) => s.name), ...p.rounds.flatMap((r) => r.matches.flatMap((m) => [m.a?.name, m.b?.name]))]),
  ...d.sections.flatMap((s) => s.rounds.flatMap((r) => r.matches.flatMap((m) => [m.a?.name, m.b?.name]))),
]

/**
 * 06/12 (Import de brackets sans payer): the confirmation screen. What the engine read (pasted text, the browser
 * extension) is shown as editable pools (name, standings, rounds) and bracket parts (kind, rounds), with names (the
 * known teams proposed), scores and round titles, and our team. Nothing is written before « Utiliser ce bracket »; the
 * tournament's dialog then writes it like a link import (planImport: fills what is empty, never overwrites the staff's
 * data). Standings are shown to check the read; what is written is each team's pool and the pool matches.
 */
export function BracketReviewDialog({ open, onOpenChange, bracket, source, knownTeams, groupName, pages = 1, onConfirm }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  bracket: ParsedBracket | null
  /** Where it was read (shown, never opened): « Toornament · play.toornament.com », « Texte copié ». */
  source: string
  /** The tournament's teams (their spelling wins). */
  knownTeams: readonly string[]
  groupName: string
  /** How many pages the extension sent, joined into this one (a pool or a round per page on Toornament). */
  pages?: number
  onConfirm: (imp: ImportedBracket, ourTeamKey: string | null) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<ParsedBracket>({ sections: [] })
  const [our, setOur] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !bracket) return
    const d = localizeTitles(withCanonicalNames(bracket, knownTeams), t)
    setDraft(d)
    const names = [...new Set(teamsOf(d).filter((n): n is string => !!n))]
    setOur(guessOurTeam(names.map((n) => ({ key: normName(n), name: n, players: [] })), groupName))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opening the dialog starts from what was read
  }, [open, bracket])

  const names = useMemo(() => [...new Set([...knownTeams, ...teamsOf(draft)].filter((n): n is string => !!n?.trim()))].sort((a, b) => a.localeCompare(b)), [draft, knownTeams])
  const imp = useMemo(() => bracketToImport(draft), [draft])
  const unknown = knownTeams.length ? imp.teams.filter((x) => !matchKnown(x.name, knownTeams)).length : 0
  const pools = draft.pools ?? []

  // ── Edits ──
  const edit = (fn: (d: ParsedBracket) => void) => setDraft((d) => { const c: ParsedBracket = JSON.parse(JSON.stringify(d)); fn(c); return c })
  const setEntry = (at: At, ri: number, mi: number, side: 'a' | 'b', patch: Partial<ParsedEntry> | null) => edit((d) => {
    const m = roundsAt(d, at)[ri].matches[mi]
    m[side] = patch === null ? null : { name: '', score: null, ...(m[side] ?? {}), ...patch }
  })

  const field = 'h-7 rounded border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold'
  const addLink = 'flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline'
  const removeBtn = 'rounded p-1 text-hextech-text-dim hover:text-hextech-red'
  const scoreInput = (at: At, ri: number, mi: number, side: 'a' | 'b', e: ParsedEntry | null) => (
    <input inputMode="numeric" value={e?.score ?? ''} aria-label={t('tournament.review.score')} placeholder="–"
      onChange={(ev) => { const n = parseInt(ev.target.value.replace(/\D/g, ''), 10); setEntry(at, ri, mi, side, { score: Number.isFinite(n) ? Math.min(99, n) : null }) }}
      className={cn(field, 'w-9 text-center tabular-nums')} />
  )
  const nameInput = (at: At, ri: number, mi: number, side: 'a' | 'b', e: ParsedEntry | null) => {
    const isKnown = !e?.name || !knownTeams.length || !!matchKnown(e.name, knownTeams)
    return (
      <input list="review-names" value={e?.name ?? ''} placeholder={t('tournament.review.tbd')} aria-label={t('tournament.review.team')}
        onChange={(ev) => setEntry(at, ri, mi, side, ev.target.value ? { name: ev.target.value.slice(0, 80) } : null)}
        title={isKnown ? undefined : t('tournament.review.newTeam')}
        className={cn(field, 'min-w-0 flex-1', !isKnown && 'border-hextech-gold/60')} />
    )
  }
  /** narrow: beside a pool's standings (two columns at most, so names stay readable). */
  const roundsGrid = (at: At, rounds: readonly ParsedRound[], narrow = false) => (
    <div className={cn('grid gap-3 md:grid-cols-2', !narrow && 'xl:grid-cols-3')}>
      {rounds.map((r, ri) => (
        <div key={ri} className="rounded-md border border-hextech-border-dim p-2" data-testid="review-round">
          <div className="mb-1.5 flex items-center gap-1.5">
            <input value={r.title ?? ''} placeholder={t('tournament.review.roundN', { n: ri + 1 })} aria-label={t('tournament.review.roundTitle')}
              onChange={(e) => edit((d) => { roundsAt(d, at)[ri].title = e.target.value.slice(0, 40) || null })} className={cn(field, 'min-w-0 flex-1 font-semibold')} />
            <button type="button" onClick={() => edit((d) => { roundsAt(d, at).splice(ri, 1) })} aria-label={t('tournament.review.removeRound')} className={removeBtn}><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
          <ul className="space-y-1.5">
            {r.matches.map((m, mi) => (
              <li key={mi} className={cn('rounded border border-transparent p-1', m.a && m.b && normName(m.a.name) === normName(m.b.name) && 'border-hextech-red/60')} data-testid="review-match">
                <div className="flex items-center gap-1">{nameInput(at, ri, mi, 'a', m.a)}{scoreInput(at, ri, mi, 'a', m.a)}
                  <button type="button" onClick={() => edit((d) => { roundsAt(d, at)[ri].matches.splice(mi, 1) })} aria-label={t('tournament.review.removeMatch')} className="rounded p-0.5 text-hextech-text-dim hover:text-hextech-red"><X className="h-3.5 w-3.5" /></button>
                </div>
                <div className="mt-1 flex items-center gap-1 pr-5">{nameInput(at, ri, mi, 'b', m.b)}{scoreInput(at, ri, mi, 'b', m.b)}</div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => edit((d) => { roundsAt(d, at)[ri].matches.push({ a: null, b: null }) })} className={cn(addLink, 'mt-1.5')}>
            <Plus className="h-3 w-3" aria-hidden />{t('tournament.review.addMatch')}
          </button>
        </div>
      ))}
    </div>
  )
  const standingsTable = (p: ParsedPool) => (
    <table className="w-full text-xs tabular-nums" data-testid="review-standings">
      <caption className="sr-only">{t('tournament.review.standings')}</caption>
      <thead>
        <tr className="text-[10px] uppercase tracking-wider text-hextech-text-dim">
          <th className="w-7 py-0.5 text-left font-semibold">#</th>
          <th className="py-0.5 text-left font-semibold">{t('tournament.review.team')}</th>
          <th className="w-8 py-0.5 text-right font-semibold">{t('tournament.review.standingWins')}</th>
          <th className="w-8 py-0.5 text-right font-semibold">{t('tournament.review.standingLosses')}</th>
          <th className="w-9 py-0.5 text-right font-semibold">{t('tournament.review.standingPoints')}</th>
        </tr>
      </thead>
      <tbody>
        {p.standings.map((s, i) => (
          <tr key={i} className="border-t border-hextech-border-dim/50 text-hextech-text-bright">
            <td className="py-0.5 text-hextech-text-dim">{s.rank ?? '–'}</td>
            <td className="truncate py-0.5">{s.name}</td>
            <td className="py-0.5 text-right">{s.wins ?? '–'}</td>
            <td className="py-0.5 text-right">{s.losses ?? '–'}</td>
            <td className="py-0.5 text-right">{s.points ?? '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[1000px] overflow-y-auto p-5" data-testid="bracket-review">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">
            {t('tournament.review.kicker', { source })}{pages > 1 && ` · ${t('tournament.review.pages', { count: pages })}`}
          </DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t('tournament.review.title')}</DialogTitle>
          <p className="mt-1.5 text-xs text-hextech-text-dim">{t('tournament.review.hint')}</p>
        </div>
        <datalist id="review-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
        {draft.sections.length === 0 && pools.length === 0 && <p className="py-6 text-center text-sm text-hextech-text-dim">{t('tournament.review.empty')}</p>}
        <div className="space-y-4">
          {pools.length > 0 && (
            <div className="space-y-3" data-testid="review-pools">
              <h3 className="font-condensed text-sm font-bold uppercase tracking-wider text-hextech-text-dim">{t('tournament.review.pools')}</h3>
              {pools.map((p, pi) => (
                <section key={pi} className="rounded-lg border border-hextech-border-dim p-3" data-testid="review-pool">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <input value={p.name} aria-label={t('tournament.review.poolName')} onChange={(e) => edit((d) => { d.pools![pi].name = e.target.value.slice(0, 40) })}
                      className={cn(field, 'h-8 w-48 font-semibold', (p.name === UNNAMED_POOL || !p.name.trim()) && 'border-hextech-gold/60')} />
                    {(p.name === UNNAMED_POOL || !p.name.trim()) && <span className="text-xs text-hextech-gold">{t('tournament.review.poolUnnamed')}</span>}
                    {p.rounds.length > 0 && <span className="text-xs text-hextech-text-dim">{t('tournament.review.rounds', { count: p.rounds.length })}</span>}
                    <button type="button" onClick={() => edit((d) => { d.pools![pi].rounds.push({ title: null, matches: [{ a: null, b: null }] }) })} className={cn(addLink, 'ml-auto')}>
                      <Plus className="h-3 w-3" aria-hidden />{t('tournament.review.addRound')}
                    </button>
                    <button type="button" onClick={() => edit((d) => { d.pools!.splice(pi, 1) })} aria-label={t('tournament.review.removePool')} className={removeBtn}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className={cn('grid gap-3', p.standings.length > 0 && p.rounds.length > 0 && 'lg:grid-cols-[minmax(220px,280px)_1fr]')}>
                    {p.standings.length > 0 && <div className="max-w-md self-start rounded-md border border-hextech-border-dim bg-hextech-dark p-2 lg:sticky lg:top-0 lg:z-[1]">{standingsTable(p)}</div>}
                    {p.rounds.length > 0 && roundsGrid({ pool: true, i: pi }, p.rounds, p.standings.length > 0)}
                  </div>
                </section>
              ))}
            </div>
          )}
          {draft.sections.map((s, si) => (
            <section key={si} className="rounded-lg border border-hextech-border-dim p-3" data-testid="review-section">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <TournamentSelect<SectionKind> value={s.kind} onChange={(v) => { if (v) edit((d) => { d.sections[si].kind = v }) }} ariaLabel={t('tournament.review.sectionKind')} className="w-48"
                  options={KINDS.map((k) => ({ value: k, label: t(`tournament.review.kind.${k}`) }))} testId="review-kind" />
                <span className="text-xs text-hextech-text-dim">{t('tournament.review.rounds', { count: s.rounds.length })}</span>
                <button type="button" onClick={() => edit((d) => { d.sections[si].rounds.push({ title: null, matches: [{ a: null, b: null }] }) })} className={cn(addLink, 'ml-auto')}>
                  <Plus className="h-3 w-3" aria-hidden />{t('tournament.review.addRound')}
                </button>
                <button type="button" onClick={() => edit((d) => { d.sections.splice(si, 1) })} aria-label={t('tournament.review.removeSection')} className={removeBtn}><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {roundsGrid({ pool: false, i: si }, s.rounds)}
            </section>
          ))}
          <div className="flex flex-wrap gap-4">
            <button type="button" onClick={() => edit((d) => { (d.pools ??= []).push({ name: `${t('tournament.review.addPool')} ${String.fromCharCode(65 + (d.pools?.length ?? 0) % 26)}`, standings: [], rounds: [{ title: null, matches: [{ a: null, b: null }] }] }) })} className={addLink}>
              <Plus className="h-3 w-3" aria-hidden />{t('tournament.review.addPool')}
            </button>
            <button type="button" onClick={() => edit((d) => { d.sections.push({ kind: d.sections.some((x) => x.kind === 'upper') ? 'lower' : 'single', title: null, rounds: [{ title: null, matches: [{ a: null, b: null }] }] }) })} className={addLink}>
              <Plus className="h-3 w-3" aria-hidden />{t('tournament.review.addSection')}
            </button>
          </div>
        </div>
        <div className="sticky -bottom-5 z-20 -mx-5 -mb-5 flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim bg-hextech-dark px-5 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <TournamentSelect value={our} onChange={setOur} ariaLabel={t('tournament.import.ourTeam')} noneLabel={t('tournament.import.ourTeamNone')} className="w-[260px]"
              options={imp.teams.map((x) => ({ value: x.key, label: x.name }))} testId="review-our" />
            <span className="text-hextech-text-dim" data-testid="review-summary">
              {pools.length > 0 && `${t('tournament.review.poolsSummary', { count: pools.length })} · `}
              {t('tournament.review.summary', { matches: imp.matches.length, teams: imp.teams.length })}
              {unknown > 0 && <span className="text-hextech-gold"> · {t('tournament.review.unknown', { count: unknown })}</span>}
            </span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
            {/* A standings page alone still puts each team in its pool. */}
            <Button disabled={imp.matches.length === 0 && imp.teams.length === 0} onClick={() => { onConfirm(imp, our && imp.teams.some((x) => x.key === our) ? our : null); onOpenChange(false) }} data-testid="review-confirm">
              {t('tournament.review.confirm')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
