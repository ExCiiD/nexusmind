import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, Hourglass, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/useToast'
import { championDisplayName } from '@/lib/championDisplay'
import { getChampionRoles } from '@/lib/championRoles'
import type { Team } from '@/lib/ipc'
import { useGroupRoster } from '@/hooks/useGroupRoster'
import { playerOfTeamMember, type Roster } from '@/lib/rosterCore'
import {
  ANSWER_KINDS, LIBRARY_LIMITS, answersProblem, type AnswerKind, type DraftAnswer, type DraftThreat,
} from '@/lib/draftLibraryCore'
import { ChampIcon } from './shared'
import { useAnalystCanEdit } from './useAnalystAccess'
import { ChampionPickerDialog, LIBRARY_HEIGHT, LibraryColumn, SuggestionStrip, TONES, libraryErrorText, useDraftLibrary } from './DraftLibraryShared'

type Lane = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
const laneOf = (role: string | null | undefined): Lane | null => {
  const r = (role ?? '').toUpperCase()
  if (r === 'BOTTOM' || r === 'BOT') return 'ADC'
  if (r === 'UTILITY') return 'SUPPORT'
  return (['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const).find((l) => l === r) ?? null
}
const mainLane = (champion: string): Lane | null => laneOf(getChampionRoles(champion)[0])

/**
 * The team's players with their pool (champion keys, best first), from the group's team (Champion Pool). 12/12
 * (DECISIONS « Un seul roster partout »): the lane and the order are the roster's (rosterCore): starter, sub, then
 * trial of each lane, so a lane's player is its starter; a team line the roster does not know is left out.
 */
const STATUS_RANK = { starter: 0, sub: 1, trial: 2 } as const
function teamPools(team: Team | null, roster: Roster): Array<{ name: string; lane: Lane | null; pool: string[] }> {
  const known = roster.players.length > 0
  return (team?.members ?? [])
    .map((m) => ({ m, p: playerOfTeamMember(roster, m.id) }))
    .filter(({ p }) => !known || p)
    .sort((a, b) => (a.p ? STATUS_RANK[a.p.status] : 3) - (b.p ? STATUS_RANK[b.p.status] : 3))
    .map(({ m, p }) => ({
      name: m.displayName || m.ign || '',
      lane: known ? laneOf(p?.lane) : laneOf(m.role),
      pool: [...(m.champPool ?? [])].sort((a, b) => (b.masteryPoints ?? 0) - (a.masteryPoints ?? 0)).map((e) => e.championKey),
    }))
}

/**
 * Drafter lot 7, Draft Sim › Réponses (maquette 13e, option A): the team's library, valid against every opponent.
 * Threats known → answers to the selected threat → synergies with the selected answer. No opponent picker: the threat
 * lists per opponent live in the Préparation (lot 11). Players read, the staff edits; each threat is its own row.
 */
export function DraftAnswersSection({ groupId, team }: { groupId: string; team: Team | null }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const canEdit = useAnalystCanEdit(groupId)
  const { state, retry, reload, update } = useDraftLibrary(groupId)
  const [threatSel, setThreatSel] = useState<string | null>(null)
  const [answerSel, setAnswerSel] = useState<string | null>(null)
  const [picker, setPicker] = useState<null | 'threat' | 'answer' | 'synergy'>(null)
  const [opponentPicks, setOpponentPicks] = useState<string[]>([])

  // « Souvent joués par tes adversaires »: the opponents' picks of the journal, most frequent first.
  useEffect(() => {
    let live = true
    void window.api.draftLogList?.(groupId).then((entries) => {
      const n = new Map<string, number>()
      for (const e of entries) for (const p of e.theirPicks) n.set(p.champion, (n.get(p.champion) ?? 0) + 1)
      if (live) setOpponentPicks([...n.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c))
    }).catch(() => {})
    return () => { live = false }
  }, [groupId])

  const threats = useMemo(() => (state.kind === 'ready' ? state.lib.threats : []), [state])
  const threat = threats.find((x) => x.champion === threatSel) ?? threats[0] ?? null
  const answer = threat?.answers.find((a) => a.champion === answerSel) ?? threat?.answers[0] ?? null
  const roster = useGroupRoster(groupId, team?.members)
  const pools = useMemo(() => teamPools(team, roster), [team, roster])

  const failed = (err: unknown) => {
    const conflict = /DRAFT_LIBRARY_CONFLICT/.test(err instanceof Error ? err.message : String(err))
    toast({ title: t(conflict ? 'draftLibrary.conflict' : 'draftLibrary.saveFailed'), description: conflict ? undefined : libraryErrorText(err, t), variant: conflict ? undefined : 'destructive' })
    void reload()
  }
  const replaceThreat = (x: DraftThreat) => update((lib) => ({ ...lib, threats: lib.threats.map((y) => (y.id === x.id ? x : y)) }))
  const save = (th: DraftThreat, answers: DraftAnswer[], note = th.note) => {
    const problem = answersProblem(th.champion, answers)
    if (problem) { toast({ title: t(`draftLibrary.errors.${problem}`), variant: 'destructive' }); return }
    replaceThreat({ ...th, answers, note })
    window.api.draftThreatSave?.(th.id, { answers, note }, th.updatedAt).then(replaceThreat, failed)
  }
  const addThreat = (champion: string) => {
    if (threats.some((x) => x.champion === champion)) { setThreatSel(champion); return }
    window.api.draftThreatCreate?.(groupId, champion).then((x) => {
      update((lib) => ({ ...lib, threats: [...lib.threats, x].sort((a, b) => a.champion.localeCompare(b.champion)) }))
      setThreatSel(x.champion); setAnswerSel(null)
    }, failed)
  }
  const removeThreat = (x: DraftThreat) => {
    update((lib) => ({ ...lib, threats: lib.threats.filter((y) => y.id !== x.id) }))
    window.api.draftThreatDelete?.(x.id).catch(failed)
  }
  const addAnswer = (champion: string) => {
    if (!threat || threat.answers.some((a) => a.champion === champion)) return
    save(threat, [...threat.answers, { champion, kind: 'counter', synergies: [] }])
    setAnswerSel(champion)
  }
  const patchAnswer = (champion: string, patch: Partial<DraftAnswer>) => {
    if (threat) save(threat, threat.answers.map((a) => (a.champion === champion ? { ...a, ...patch } : a)))
  }
  const addSynergy = (champion: string) => {
    if (answer && !answer.synergies.some((s) => s.champion === champion)) patchAnswer(answer.champion, { synergies: [...answer.synergies, { champion }] })
  }

  if (state.kind === 'loading') return <div className="grid grid-cols-3 gap-3" aria-busy="true" aria-label={t('draftLibrary.loading')} style={{ height: LIBRARY_HEIGHT }}><Skeleton className="h-full" /><Skeleton className="h-full" /><Skeleton className="h-full" /></div>
  if (state.kind === 'missing') return <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('analyst.common.notDeployed')} />
  if (state.kind === 'error') return <ErrorState title={t('draftLibrary.loadFailed')} cause={state.cause} onRetry={retry} />

  // Suggestions, computed from existing data (never stored).
  const threatLane = threat ? mainLane(threat.champion) : null
  const lanePlayer = pools.find((p) => p.lane === threatLane && p.pool.length) ?? null
  const answerSuggestions = threat && lanePlayer
    ? lanePlayer.pool.filter((c) => c !== threat.champion && !threat.answers.some((a) => a.champion === c)) : []
  const answerLane = answer ? mainLane(answer.champion) : null
  const synergySuggestions = answer
    ? [...new Set(pools.filter((p) => p.lane !== answerLane).flatMap((p) => p.pool.slice(0, 6)))]
      .filter((c) => c !== answer.champion && c !== threat?.champion && !answer.synergies.some((s) => s.champion === c)) : []
  const threatSuggestions = opponentPicks.filter((c) => !threats.some((x) => x.champion === c))

  const synergyCount = (x: DraftThreat) => x.answers.reduce((n, a) => n + a.synergies.length, 0)
  const laneLabel = (c: string) => { const l = mainLane(c); return l ? t(`draftLibrary.lanes.${l}`) : '' }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" style={{ height: LIBRARY_HEIGHT }} data-testid="draft-answers">
      <p className="flex shrink-0 items-baseline gap-4 rounded-md border border-hextech-border-dim border-l-2 border-l-series-teal bg-hextech-dark px-4 py-2 text-xs text-ink">
        <BookOpen aria-hidden className="h-3.5 w-3.5 shrink-0 self-center text-series-teal" />
        <strong className="shrink-0 font-semibold text-ink-hi">{t('draftLibrary.answers.bannerTitle')}</strong>
        <span className="min-w-0">{t('draftLibrary.answers.banner')}</span>
      </p>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-3">
        <LibraryColumn tone="threat" letter="!" label={t('draftLibrary.answers.threats')} title={t('draftLibrary.answers.threats')} subtitle={t('draftLibrary.answers.threatsSub')} count={threats.length}
          footer={<SuggestionStrip title={t('draftLibrary.answers.oftenPlayed')} hint={t(canEdit ? 'draftLibrary.answers.oftenPlayedHint' : 'draftLibrary.answers.oftenPlayedHintRead')} champions={threatSuggestions} onPick={addThreat} canEdit={canEdit} />}>
          {threats.length === 0 && <p className="px-2 py-6 text-center text-sm text-ink-low">{t(canEdit ? 'draftLibrary.answers.noThreat' : 'draftLibrary.answers.noThreatRead')}</p>}
          <ul className="space-y-2">
            {threats.map((x) => (
              <LibraryRow key={x.id} tone="threat" champion={x.champion} selected={x.id === threat?.id} canEdit={canEdit}
                onSelect={() => { setThreatSel(x.champion); setAnswerSel(null) }} onRemove={() => removeThreat(x)}
                sub={[laneLabel(x.champion), t('draftLibrary.answers.counts', { answers: x.answers.length, synergies: synergyCount(x) })].filter(Boolean).join(' · ')} />
            ))}
            {canEdit && <AddRow label={t('draftLibrary.answers.addThreat')} onClick={() => setPicker('threat')} />}
          </ul>
        </LibraryColumn>

        <LibraryColumn tone="answer" letter="R" label={t('draftLibrary.answers.answersTitle', { name: threat ? championDisplayName(threat.champion) : '' })}
          title={threat ? t('draftLibrary.answers.answersTitle', { name: championDisplayName(threat.champion) }) : t('draftLibrary.answers.answersEmpty')}
          subtitle={t('draftLibrary.answers.answersSub')} count={threat?.answers.length ?? 0}
          footer={threat && lanePlayer ? <SuggestionStrip title={t('draftLibrary.answers.inPool', { name: lanePlayer.name })} hint={t('draftLibrary.answers.inPoolHint', { name: championDisplayName(threat.champion) })} champions={answerSuggestions} onPick={addAnswer} canEdit={canEdit && threat.answers.length < LIBRARY_LIMITS.answers} /> : undefined}>
          {!threat
            ? <p className="px-2 py-6 text-center text-sm text-ink-low">{t('draftLibrary.answers.pickThreat')}</p>
            : (
              <ul className="space-y-2">
                {threat.answers.length === 0 && <li className="px-2 py-4 text-center text-sm text-ink-low">{t(canEdit ? 'draftLibrary.answers.noAnswer' : 'draftLibrary.answers.noAnswerRead')}</li>}
                {threat.answers.map((a) => (
                  <LibraryRow key={a.champion} tone="answer" champion={a.champion} selected={a.champion === answer?.champion} canEdit={canEdit}
                    onSelect={() => setAnswerSel(a.champion)} onRemove={() => save(threat, threat.answers.filter((x) => x.champion !== a.champion))}
                    note={a.note ?? null} onNote={(note) => patchAnswer(a.champion, { note })}
                    badge={<KindChip kind={a.kind} canEdit={canEdit} onChange={(kind) => patchAnswer(a.champion, { kind })} />} />
                ))}
                {canEdit && threat.answers.length < LIBRARY_LIMITS.answers && <AddRow label={t('draftLibrary.answers.addAnswer')} onClick={() => setPicker('answer')} />}
              </ul>
            )}
        </LibraryColumn>

        <LibraryColumn tone="synergy" letter="S" label={t('draftLibrary.answers.synergiesTitle', { name: answer ? championDisplayName(answer.champion) : '' })}
          title={answer ? t('draftLibrary.answers.synergiesTitle', { name: championDisplayName(answer.champion) }) : t('draftLibrary.answers.synergiesEmpty')}
          subtitle={t('draftLibrary.answers.synergiesSub')} count={answer?.synergies.length ?? 0}
          footer={answer ? <SuggestionStrip title={t('draftLibrary.answers.knownSynergies')} hint={t('draftLibrary.answers.knownSynergiesHint')} champions={synergySuggestions} onPick={addSynergy} canEdit={canEdit && answer.synergies.length < LIBRARY_LIMITS.synergies} /> : undefined}>
          {!answer
            ? <p className="px-2 py-6 text-center text-sm text-ink-low">{t('draftLibrary.answers.pickAnswer')}</p>
            : (
              <ul className="space-y-2">
                {answer.synergies.length === 0 && <li className="px-2 py-4 text-center text-sm text-ink-low">{t(canEdit ? 'draftLibrary.answers.noSynergy' : 'draftLibrary.answers.noSynergyRead')}</li>}
                {answer.synergies.map((s) => (
                  <LibraryRow key={s.champion} tone="synergy" champion={s.champion} canEdit={canEdit}
                    onRemove={() => patchAnswer(answer.champion, { synergies: answer.synergies.filter((x) => x.champion !== s.champion) })}
                    note={s.note ?? null} onNote={(note) => patchAnswer(answer.champion, { synergies: answer.synergies.map((x) => (x.champion === s.champion ? { ...x, note } : x)) })} />
                ))}
                {canEdit && answer.synergies.length < LIBRARY_LIMITS.synergies && <AddRow label={t('draftLibrary.answers.addSynergy')} onClick={() => setPicker('synergy')} />}
              </ul>
            )}
        </LibraryColumn>
      </div>
      <ChampionPickerDialog open={picker !== null} onOpenChange={(o) => { if (!o) setPicker(null) }}
        title={picker === 'threat' ? t('draftLibrary.answers.addThreat') : picker === 'answer' ? t('draftLibrary.answers.addAnswerTo', { name: threat ? championDisplayName(threat.champion) : '' }) : t('draftLibrary.answers.addSynergyTo', { name: answer ? championDisplayName(answer.champion) : '' })}
        exclude={picker === 'threat' ? threats.map((x) => x.champion)
          : picker === 'answer' ? [threat?.champion ?? '', ...(threat?.answers.map((a) => a.champion) ?? [])]
            : [answer?.champion ?? '', ...(answer?.synergies.map((s) => s.champion) ?? [])]}
        onPick={(c) => (picker === 'threat' ? addThreat(c) : picker === 'answer' ? addAnswer(c) : addSynergy(c))} />
    </div>
  )
}

function KindChip({ kind, canEdit, onChange }: { kind: AnswerKind; canEdit: boolean; onChange: (k: AnswerKind) => void }) {
  const { t } = useTranslation()
  const next = ANSWER_KINDS[(ANSWER_KINDS.indexOf(kind) + 1) % ANSWER_KINDS.length]
  const cls = 'relative z-10 shrink-0 rounded-sm border border-series-teal px-1.5 py-0.5 font-display text-[10px] font-bold uppercase tracking-wider text-series-teal'
  if (!canEdit) return <span className={cls}>{t(`draftLibrary.kinds.${kind}`)}</span>
  return (
    <button type="button" className={cn(cls, 'hover:bg-series-teal/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link')}
      title={t('draftLibrary.answers.kindNext', { kind: t(`draftLibrary.kinds.${next}`) })} onClick={(e) => { e.stopPropagation(); onChange(next) }}>
      {t(`draftLibrary.kinds.${kind}`)}
    </button>
  )
}

function AddRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick}
        className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-hextech-border py-2.5 text-xs text-ink hover:border-hextech-gold hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <Plus aria-hidden className="h-3.5 w-3.5" />{label}
      </button>
    </li>
  )
}

/** A champion of a column: icon, name, a line under it (lane and counts, or the note the staff edits), a badge, ×. */
function LibraryRow({ tone, champion, sub, note, onNote, badge, selected = false, canEdit, onSelect, onRemove }: {
  tone: 'threat' | 'answer' | 'synergy'
  champion: string
  sub?: string
  note?: string | null
  onNote?: (note: string | null) => void
  badge?: ReactNode
  selected?: boolean
  canEdit: boolean
  onSelect?: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [armed, setArmed] = useState(false)
  const name = championDisplayName(champion)
  const c = TONES[tone]
  const commit = (v: string) => { setEditing(false); const next = v.trim().slice(0, LIBRARY_LIMITS.note) || null; if (next !== (note ?? null)) onNote?.(next) }
  return (
    <li className={cn('relative flex items-center gap-3 rounded-md border bg-hextech-black/40 px-2.5 py-2 transition-colors',
      selected ? 'border-hextech-gold bg-hextech-gold/5' : 'border-hextech-border-dim', onSelect && 'hover:border-hextech-border')}>
      <span className={cn('shrink-0 rounded border-2 p-px', selected ? 'border-hextech-gold' : c.border)}><ChampIcon championKey={champion} size={36} /></span>
      <div className="min-w-0 flex-1">
        {onSelect
          ? <button type="button" className="block max-w-full truncate text-left font-display text-sm font-bold uppercase tracking-wide text-ink-hi after:absolute after:inset-0 after:rounded-md after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" aria-pressed={selected} onClick={(e) => { e.stopPropagation(); onSelect() }}>{name}</button>
          : <span className="block truncate font-display text-sm font-bold uppercase tracking-wide text-ink-hi">{name}</span>}
        {onNote && editing
          ? <Input autoFocus defaultValue={note ?? ''} maxLength={LIBRARY_LIMITS.note} aria-label={t('draftLibrary.noteFor', { name })} className="relative z-10 mt-0.5 h-7 text-xs"
            onClick={(e) => e.stopPropagation()} onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); if (e.key === 'Escape') setEditing(false) }} />
          : onNote
            ? canEdit
              ? <button type="button" className={cn('relative z-10 block max-w-full truncate text-left text-xs hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', note ? 'text-ink' : 'italic text-ink-low')}
                onClick={(e) => { e.stopPropagation(); setEditing(true) }}>{note || t('draftLibrary.addNote')}</button>
              : note ? <span className="block truncate text-xs text-ink">{note}</span> : null
            : sub ? <span className="block truncate text-xs text-ink-low">{sub}</span> : null}
      </div>
      {badge}
      {canEdit && (
        armed
          ? <button type="button" className="relative z-10 shrink-0 rounded-sm border border-hextech-red px-1.5 py-0.5 text-[10px] font-semibold uppercase text-hextech-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
            onClick={(e) => { e.stopPropagation(); setArmed(false); onRemove() }} onBlur={() => setArmed(false)} autoFocus>{t('draftLibrary.confirmRemove')}</button>
          : <button type="button" aria-label={t('draftLibrary.remove', { name })} className="relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-sm border border-hextech-border-dim text-ink-low hover:border-hextech-red hover:text-hextech-red focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
            onClick={(e) => { e.stopPropagation(); setArmed(true) }}><X aria-hidden className="h-3.5 w-3.5" /></button>
      )}
    </li>
  )
}
