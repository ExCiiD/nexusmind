import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Hourglass, Plus, Users, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { RoleGlyph } from '@/components/team/RoleGlyph'
import { PlayerStatusBadge } from '@/components/team/PlayerStatusBadge'
import { useGroupRoster } from '@/hooks/useGroupRoster'
import { defaultOfLane, type RosterPlayer } from '@/lib/rosterCore'
import { useToast } from '@/hooks/useToast'
import { championDisplayName } from '@/lib/championDisplay'
import type { Team } from '@/lib/ipc'
import {
  COMP_LANES, LIBRARY_LIMITS, addPick, compPicks, compositionProblem, emptyLanes, isLinked, linkedLanesOf, partnersOf,
  removePick, setIrreplaceable, setLinked, setPickKind,
  type ChampionNote, type CompLane, type CompLaneEntry, type DraftComposition, type DraftCompositionInput, type PickKind,
} from '@/lib/draftLibraryCore'
import { ChampIcon } from './shared'
import { useAnalystCanEdit } from './useAnalystAccess'
import { ChampionPickerDialog, LIBRARY_HEIGHT, libraryErrorText, useDraftLibrary } from './DraftLibraryShared'

type Draft = DraftCompositionInput & { id: string | null; updatedAt: string }
type PickerTarget = { kind: 'lane'; lane: CompLane } | { kind: 'ban' } | { kind: 'threat' }

const toDraft = (c: DraftComposition): Draft => ({
  id: c.id, updatedAt: c.updatedAt, opponentKey: c.opponentKey, name: c.name, note: c.note, active: c.active, position: c.position,
  champions: c.champions, priorityBans: c.priorityBans, threats: c.threats,
})
const sameDraft = (a: Draft, b: Draft) => JSON.stringify({ ...a, updatedAt: '' }) === JSON.stringify({ ...b, updatedAt: '' })

/**
 * Drafter lot 7, Draft Sim › Compositions (maquette 10, SPEC 6.4): the team's compositions, general or tied to an
 * opponent. 5 lanes with alternatives, each pick flex (passe-partout, the default) or situational with its linked lanes
 * and its « va avec » checks (a link counts both ways, an unchecked situational pick of a linked lane is incompatible),
 * 1 to 3 irreplaceables, priority bans, possible threats, a note and « Aide en salle » (active). Players read.
 * A composition is saved as a whole (the server refuses an incomplete one): « Enregistrer » once it is valid.
 */
export function DraftCompositionsSection({ groupId, team }: { groupId: string; team: Team | null }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const canEdit = useAnalystCanEdit(groupId)
  const { state, retry, reload, update } = useDraftLibrary(groupId)
  // 12/12 (DECISIONS « Un seul roster partout »): each lane's player is the roster's (rosterCore), an empty lane stays empty.
  const roster = useGroupRoster(groupId, team?.members)
  const comps = useMemo(() => (state.kind === 'ready' ? state.lib.compositions : []), [state])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const [picker, setPicker] = useState<PickerTarget | null>(null)
  const [pendingSwitch, setPendingSwitch] = useState<null | (() => void)>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [opponents, setOpponents] = useState<Array<{ key: string; name: string }>>([])

  useEffect(() => {
    let live = true
    void window.api.draftLogList?.(groupId).then((entries) => {
      const m = new Map<string, string>()
      for (const e of entries) if (e.opponentKey && e.opponentName) m.set(e.opponentKey, e.opponentName)
      if (live) setOpponents([...m.entries()].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name)))
    }).catch(() => {})
    return () => { live = false }
  }, [groupId])

  const [base, setBase] = useState<DraftComposition | null>(null)
  // First opening: the first composition.
  useEffect(() => { if (selectedId === null && !draft && comps.length) setSelectedId(comps[0].id) }, [comps, selectedId, draft])
  const saved = selectedId && selectedId !== 'new' ? comps.find((c) => c.id === selectedId) ?? null : null
  // The composition shown follows the server (Realtime, another coach) while it is not being edited here.
  useEffect(() => {
    if (selectedId === 'new') return
    if (!saved) { if (selectedId) { setDraft(null); setBase(null); setSelectedId(null) } return }
    setDraft((d) => (!d || d.id !== saved.id || !base || sameDraft(d, toDraft(base)) ? toDraft(saved) : d))
    setBase(saved)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.id, saved?.updatedAt])
  const dirty = !!draft && (draft.id === null || !base || !sameDraft(draft, toDraft(base)))

  const guard = (go: () => void) => { if (dirty && canEdit) setPendingSwitch(() => go); else go() }
  const select = (c: DraftComposition) => guard(() => { setSelectedId(c.id); setDraft(toDraft(c)); setBase(c); setPick(null) })
  const startNew = () => guard(() => {
    setSelectedId('new'); setBase(null); setPick(null)
    setDraft({ id: null, updatedAt: '', opponentKey: null, name: t('draftLibrary.comps.newName'), note: null, active: false,
      position: Math.min(999, comps.reduce((n, c) => Math.max(n, c.position + 1), 0)), champions: emptyLanes(), priorityBans: [], threats: [] })
  })

  if (state.kind === 'loading') return <div className="grid grid-cols-[300px_1fr] gap-3" aria-busy="true" aria-label={t('draftLibrary.loading')} style={{ height: LIBRARY_HEIGHT }}><Skeleton className="h-full" /><Skeleton className="h-full" /></div>
  if (state.kind === 'missing') return <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('analyst.common.notDeployed')} />
  if (state.kind === 'error') return <ErrorState title={t('draftLibrary.loadFailed')} cause={state.cause} onRetry={retry} />

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d))
  const setLanes = (f: (l: CompLaneEntry[]) => CompLaneEntry[]) => setDraft((d) => (d ? { ...d, champions: f(d.champions) } : d))
  const problem = draft ? compositionProblem(draft) : null

  const failed = (err: unknown) => {
    const conflict = /DRAFT_LIBRARY_CONFLICT/.test(err instanceof Error ? err.message : String(err))
    toast({ title: t(conflict ? 'draftLibrary.conflict' : 'draftLibrary.saveFailed'), description: conflict ? undefined : libraryErrorText(err, t), variant: conflict ? undefined : 'destructive' })
    // Another coach saved first: the server's version replaces this one (the reload brings it).
    if (conflict) { setBase(null); void reload() }
  }
  const save = async () => {
    if (!draft || problem) return
    const { id, updatedAt, ...input } = draft
    setSaving(true)
    try {
      const c = id ? await window.api.draftCompositionSave!(id, input, updatedAt) : await window.api.draftCompositionCreate!(groupId, input)
      update((lib) => ({ ...lib, compositions: id ? lib.compositions.map((x) => (x.id === c.id ? c : x)) : [...lib.compositions, c] }))
      setSelectedId(c.id); setDraft(toDraft(c)); setBase(c)
      toast({ title: t('draftLibrary.comps.saved') })
    } catch (err) { failed(err) } finally { setSaving(false) }
  }
  const remove = async () => {
    if (!draft) return
    if (draft.id) {
      try { await window.api.draftCompositionDelete!(draft.id) } catch (err) { failed(err); return }
      update((lib) => ({ ...lib, compositions: lib.compositions.filter((x) => x.id !== draft.id) }))
    }
    setSelectedId(null); setDraft(null); setBase(null); setPick(null)
  }

  const shown = draft
  const pickInfo = shown && pick ? compPicks(shown).find((p) => p.champion === pick) ?? null : null
  const listItems: Array<DraftComposition | Draft> = draft?.id === null ? [...comps, draft] : comps

  return (
    <div className="grid min-h-0 grid-cols-1 items-start gap-3 xl:grid-cols-[300px_minmax(0,1fr)]" data-testid="draft-compositions">
      {/* The compositions of the group */}
      <aside aria-label={t('draftLibrary.comps.listLabel')} className="hidden min-h-0 flex-col gap-2 xl:flex" style={{ maxHeight: LIBRARY_HEIGHT }}>
        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {listItems.length === 0 && <li className="rounded-lg border border-hextech-border-dim bg-hextech-dark px-3 py-6 text-center text-sm text-ink-low">{t(canEdit ? 'draftLibrary.comps.none' : 'draftLibrary.comps.noneRead')}</li>}
          {listItems.map((c) => {
            const current = (c.id ?? 'new') === (draft?.id ?? 'new') && !!draft
            const live = current && draft ? draft : c
            const irr = live.champions.filter((e) => e.irreplaceable).length
            return (
              <li key={c.id ?? 'new'}>
                <button type="button" onClick={() => { if (c.id && 'groupId' in c) select(c) }} aria-pressed={current}
                  className={cn('w-full rounded-lg border bg-hextech-dark px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                    current ? 'border-hextech-gold bg-hextech-gold/5' : 'border-hextech-border-dim hover:border-hextech-border')}>
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-display text-base font-bold uppercase tracking-wide text-ink-hi">{live.name || t('draftLibrary.comps.newName')}</span>
                    {live.active && <span className="shrink-0 rounded-sm bg-series-orange/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-series-orange">{t('draftLibrary.comps.activeShort')}</span>}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-ink-low">{live.opponentKey ? t('draftLibrary.comps.against', { name: opponents.find((o) => o.key === live.opponentKey)?.name ?? live.opponentKey }) : t('draftLibrary.comps.general')}</span>
                  <span className="mt-2 flex gap-1">{live.champions.map((e) => (e.champion ? <ChampIcon key={e.lane} championKey={e.champion} size={30} /> : <span key={e.lane} className="h-[30px] w-[30px] rounded border border-dashed border-hextech-border-dim" />))}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-sm border border-hextech-gold/70 px-1.5 py-0.5 text-hextech-gold">{t('draftLibrary.comps.irreplaceableCount', { count: irr })}</span>
                    <span className="rounded-sm border border-hextech-border px-1.5 py-0.5 text-ink">{t('draftLibrary.comps.banCount', { count: live.priorityBans.length })}</span>
                    <span className="rounded-sm border border-hextech-border px-1.5 py-0.5 text-ink">{t('draftLibrary.comps.threatCount', { count: live.threats.length })}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {canEdit && (
          <button type="button" onClick={startNew} disabled={comps.length >= LIBRARY_LIMITS.compositionsPerGroup || draft?.id === null}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-dashed border-hextech-border py-3 text-sm text-ink hover:border-hextech-gold hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:opacity-40">
            <Plus aria-hidden className="h-4 w-4" />{t('draftLibrary.comps.new')}
          </button>
        )}
      </aside>

      {/* The selected composition */}
      {!shown
        ? <div className="grid place-items-center rounded-lg border border-hextech-border-dim bg-hextech-dark"><EmptyState icon={Users} title={t('draftLibrary.comps.emptyTitle')} description={t(canEdit ? 'draftLibrary.comps.emptyDesc' : 'draftLibrary.comps.emptyDescRead')} /></div>
        : (
          <section aria-label={shown.name} className="flex min-h-0 min-w-0 flex-col gap-2" style={{ maxHeight: LIBRARY_HEIGHT }}>
            <header className="flex shrink-0 flex-wrap items-center gap-2 rounded-lg border border-hextech-border-dim bg-hextech-dark px-3 py-2">
              {canEdit
                ? <Input value={shown.name} maxLength={LIBRARY_LIMITS.name} onChange={(e) => set({ name: e.target.value })} aria-label={t('draftLibrary.comps.name')}
                  className="h-9 min-w-[8rem] flex-1 font-display text-lg font-bold" />
                : <h3 className="min-w-0 flex-1 truncate font-display text-lg font-bold uppercase tracking-wide text-ink-hi">{shown.name}</h3>}
              <span className="hidden shrink-0 rounded-sm border border-hextech-border px-2 py-1 text-xs text-ink 2xl:inline">
                {t('draftLibrary.comps.summary', { irreplaceable: shown.champions.filter((e) => e.irreplaceable).length, situational: compPicks(shown).filter((p) => p.kind === 'situational').length })}
              </span>
              <Select value={draft?.id ?? 'new'} onValueChange={(v) => { if (v === '__new') startNew(); else { const c = comps.find((x) => x.id === v); if (c) select(c) } }}>
                <SelectTrigger className="h-9 w-40 shrink-0 text-xs xl:hidden" aria-label={t('draftLibrary.comps.listLabel')}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {comps.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.active ? ` · ${t('draftLibrary.comps.activeShort')}` : ''}</SelectItem>)}
                  {draft?.id === null && <SelectItem value="new">{draft.name || t('draftLibrary.comps.newName')}</SelectItem>}
                  {canEdit && comps.length < LIBRARY_LIMITS.compositionsPerGroup && draft?.id !== null && <SelectItem value="__new">+ {t('draftLibrary.comps.new')}</SelectItem>}
                </SelectContent>
              </Select>
              <Select value={shown.opponentKey ?? '__general'} onValueChange={(v) => set({ opponentKey: v === '__general' ? null : v })} disabled={!canEdit}>
                <SelectTrigger className="h-9 w-36 shrink-0 text-xs xl:w-40" aria-label={t('draftLibrary.comps.opponent')}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__general">{t('draftLibrary.comps.general')}</SelectItem>
                  {shown.opponentKey && !opponents.some((o) => o.key === shown.opponentKey) && <SelectItem value={shown.opponentKey}>{shown.opponentKey}</SelectItem>}
                  {opponents.map((o) => <SelectItem key={o.key} value={o.key}>{t('draftLibrary.comps.against', { name: o.name })}</SelectItem>)}
                </SelectContent>
              </Select>
              <label className="flex shrink-0 items-center gap-2 text-xs text-ink-hi">
                <Switch checked={shown.active} onCheckedChange={(v) => set({ active: v })} disabled={!canEdit} aria-label={t('draftLibrary.comps.active')} title={t('draftLibrary.comps.active')} />
                <span className="hidden 2xl:inline">{t('draftLibrary.comps.active')}</span>
              </label>
              {canEdit && (
                <span className="flex shrink-0 items-center gap-1.5">
                  <Button size="sm" disabled={!dirty || !!problem || saving} onClick={() => { void save() }} title={problem ? t(`draftLibrary.errors.${problem}`) : undefined}>{t('draftLibrary.comps.save')}</Button>
                  <Button size="sm" variant="outline" disabled={!dirty || saving} onClick={() => { if (base) { setDraft(toDraft(base)); setPick(null) } else { setDraft(null); setSelectedId(null); setPick(null) } }}>{t('draftLibrary.comps.cancel')}</Button>
                  <Button size="sm" variant="ghost" className="px-2 text-hextech-red" aria-label={t('draftLibrary.comps.delete')} title={t('draftLibrary.comps.delete')} onClick={() => setConfirmDelete(true)}><X className="h-4 w-4" /></Button>
                </span>
              )}
            </header>

            <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(210px,280px)] gap-2">
              <ol className="flex min-h-0 flex-col gap-1.5 overflow-y-auto" aria-label={t('draftLibrary.comps.lanesLabel')}>
                {shown.champions.map((e) => (
                  <LaneRow key={e.lane} entry={e} player={defaultOfLane(roster.byLane[e.lane])} canEdit={canEdit} selected={pick}
                    onSelect={setPick} onAdd={() => setPicker({ kind: 'lane', lane: e.lane })}
                    onIrreplaceable={(on) => { setLanes((l) => setIrreplaceable(l, e.lane, on)); if (on && pick && e.alternatives.some((a) => a.champion === pick)) setPick(e.champion) }}
                    onRemove={(c) => { setLanes((l) => removePick(l, c)); if (pick === c) setPick(null) }} />
                ))}
              </ol>
              <aside aria-label={t('draftLibrary.comps.linksPanel')} className="relative flex min-h-0 flex-col overflow-hidden rounded-lg border border-hextech-border-dim bg-hextech-dark before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-series-orange">
                <div className="min-h-0 flex-1 overflow-y-auto p-3">
                  {pickInfo
                    ? <LinksPanel comp={shown} champion={pickInfo.champion} canEdit={canEdit}
                      onKind={(k) => setLanes((l) => setPickKind(l, pickInfo.champion, k))}
                      onLink={(other, on) => setLanes((l) => setLinked(l, pickInfo.champion, other, on))} />
                    : <CompOverview comp={shown} canEdit={canEdit} onNote={(note) => set({ note })} />}
                </div>
                {canEdit && problem && <p role="status" className="shrink-0 border-t border-hextech-border-dim px-3 py-2 text-xs text-hextech-red">{t(`draftLibrary.errors.${problem}`)}</p>}
              </aside>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2">
              <NotesStrip title={t('draftLibrary.comps.bans')} hint={t('draftLibrary.comps.bansHint')} tone="ban" list={shown.priorityBans} max={LIBRARY_LIMITS.priorityBans} canEdit={canEdit}
                onChange={(l) => set({ priorityBans: l })} onAdd={() => setPicker({ kind: 'ban' })} />
              <NotesStrip title={t('draftLibrary.comps.threats')} hint={t('draftLibrary.comps.threatsHint')} tone="threat" list={shown.threats} max={LIBRARY_LIMITS.compThreats} canEdit={canEdit}
                onChange={(l) => set({ threats: l })} onAdd={() => setPicker({ kind: 'threat' })} />
            </div>
          </section>
        )}

      {shown && (
        <ChampionPickerDialog open={picker !== null} onOpenChange={(o) => { if (!o) setPicker(null) }}
          title={picker?.kind === 'lane' ? t('draftLibrary.comps.addTo', { lane: t(`draftLibrary.lanes.${picker.lane}`) }) : picker?.kind === 'ban' ? t('draftLibrary.comps.addBan') : t('draftLibrary.comps.addThreat')}
          exclude={picker?.kind === 'lane' ? compPicks(shown).map((p) => p.champion) : picker?.kind === 'ban' ? shown.priorityBans.map((b) => b.champion) : shown.threats.map((b) => b.champion)}
          onPick={(c) => {
            if (!picker) return
            if (picker.kind === 'lane') { setLanes((l) => addPick(l, picker.lane, c)); setPick(c) }
            else if (picker.kind === 'ban') set({ priorityBans: [...shown.priorityBans, { champion: c }] })
            else set({ threats: [...shown.threats, { champion: c }] })
          }} />
      )}
      <ConfirmDialog open={!!pendingSwitch} onOpenChange={(o) => { if (!o) setPendingSwitch(null) }} title={t('draftLibrary.comps.discardTitle')} description={t('draftLibrary.comps.discardDesc')}
        confirmLabel={t('draftLibrary.comps.discard')} onConfirm={() => { const go = pendingSwitch; setPendingSwitch(null); go?.() }} />
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title={t('draftLibrary.comps.deleteTitle', { name: shown?.name ?? '' })} description={t('draftLibrary.comps.deleteDesc')}
        onConfirm={() => { setConfirmDelete(false); void remove() }} />
    </div>
  )
}

const KIND_TONE: Record<PickKind, string> = { flex: 'text-hextech-green border-b-hextech-green', situational: 'text-series-orange border-b-series-orange' }

function LaneRow({ entry, player, canEdit, selected, onSelect, onAdd, onIrreplaceable, onRemove }: {
  entry: CompLaneEntry
  player: RosterPlayer | null
  canEdit: boolean
  selected: string | null
  onSelect: (c: string) => void
  onAdd: () => void
  onIrreplaceable: (on: boolean) => void
  onRemove: (c: string) => void
}) {
  const { t } = useTranslation()
  const picks = entry.champion ? [entry, ...entry.alternatives] : []
  const canAdd = canEdit && !entry.irreplaceable && picks.length < 1 + LIBRARY_LIMITS.alternatives
  return (
    <li className="flex shrink-0 items-stretch gap-2 rounded-lg border border-hextech-border-dim bg-hextech-dark px-2 py-1">
      <div className="flex w-[6.5rem] shrink-0 flex-col justify-center gap-1 xl:w-[7.5rem] [@media(max-height:820px)]:flex-row [@media(max-height:820px)]:items-center [@media(max-height:820px)]:justify-between">
        <span className="flex items-center gap-2">
          <RoleGlyph role={entry.lane} tone="gold" className="h-5 w-5 shrink-0" />
          <span className="min-w-0">
            <span className="block font-display text-sm font-bold text-hextech-gold">{t(`draftLibrary.lanes.${entry.lane}`)}</span>
            {player
              ? <span className="flex min-w-0 items-center gap-1 text-xs text-ink-low"><span className="truncate">{player.name}</span>{player.status !== 'starter' && <PlayerStatusBadge status={player.status} />}</span>
              : <span className="block truncate text-xs italic text-ink-low">{t('draftLibrary.comps.emptyLane')}</span>}
          </span>
        </span>
        {entry.champion && (canEdit || entry.irreplaceable) && (
          <button type="button" disabled={!canEdit} aria-pressed={entry.irreplaceable} onClick={() => onIrreplaceable(!entry.irreplaceable)}
            title={canEdit ? t(entry.irreplaceable ? 'draftLibrary.comps.irreplaceableOff' : 'draftLibrary.comps.irreplaceableOn') : undefined}
            aria-label={t('draftLibrary.comps.irreplaceable')} className={cn('shrink-0 self-start rounded-sm px-1.5 py-0.5 text-[10px] font-bold [@media(max-height:820px)]:self-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              entry.irreplaceable ? 'bg-hextech-gold text-hextech-black' : 'border border-dashed border-hextech-border text-ink-low hover:text-ink-hi')}>
            ◆<span className="[@media(max-height:820px)]:hidden"> {t('draftLibrary.comps.irreplaceable')}</span>
          </button>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {picks.map((p) => (
          <div key={p.champion} className="group relative">
            <button type="button" onClick={() => onSelect(p.champion)} aria-pressed={selected === p.champion} title={`${championDisplayName(p.champion)} · ${t(`draftLibrary.pickKinds.${p.kind}`)}`}
              className={cn('flex w-[66px] flex-col items-center rounded-md xl:w-[78px] border border-b-2 bg-hextech-black/40 px-1 pb-0.5 pt-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                KIND_TONE[p.kind], selected === p.champion ? 'border-hextech-gold ring-1 ring-hextech-gold' : 'border-x-hextech-border-dim border-t-hextech-border-dim')}>
              <ChampIcon championKey={p.champion} size={30} />
              <span className="w-full truncate text-center text-[11px] font-semibold leading-tight text-ink-hi">{championDisplayName(p.champion)}</span>
              <span className="whitespace-nowrap text-[10px] font-semibold leading-tight [@media(max-height:820px)]:hidden">{t(`draftLibrary.pickKinds.${p.kind}`)}</span>
            </button>
            {canEdit && (
              <button type="button" aria-label={t('draftLibrary.remove', { name: championDisplayName(p.champion) })} onClick={() => onRemove(p.champion)}
                className="absolute right-0.5 top-0.5 hidden h-5 w-5 place-items-center rounded-sm bg-hextech-black/80 text-ink-low hover:text-hextech-red focus-visible:grid group-hover:grid group-focus-within:grid">
                <X aria-hidden className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
        {canAdd && (
          <button type="button" onClick={onAdd} aria-label={t('draftLibrary.comps.addTo', { lane: t(`draftLibrary.lanes.${entry.lane}`) })}
            className="grid h-[48px] w-10 place-items-center rounded-md border border-dashed xl:w-12 border-hextech-border text-ink-low hover:border-hextech-gold hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
            <Plus aria-hidden className="h-4 w-4" />
          </button>
        )}
      </div>
    </li>
  )
}

function NotesStrip({ title, hint, tone, list, max, canEdit, onChange, onAdd }: {
  title: string
  hint: string
  tone: 'ban' | 'threat'
  list: ChampionNote[]
  max: number
  canEdit: boolean
  onChange: (l: ChampionNote[]) => void
  onAdd: () => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <section aria-label={title} className="relative overflow-hidden rounded-lg border border-hextech-border-dim bg-hextech-dark px-3 py-2 before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-series-rose">
      <h4 className="mb-1.5 flex items-baseline gap-2 whitespace-nowrap"><span className="font-display text-sm font-bold text-ink-hi">{title}</span><span className="truncate text-[11px] text-ink-low">{hint}</span></h4>
      <ol className={cn('grid gap-1.5', max === 5 ? 'grid-cols-5' : 'grid-cols-6')}>
        {list.map((e, i) => (
          <li key={e.champion} className="group relative flex min-w-0 flex-col items-center gap-0.5 rounded-md border border-hextech-border-dim bg-hextech-black/40 px-1 py-1">
            <span aria-hidden className="absolute left-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-sm bg-series-rose px-0.5 text-[10px] font-bold text-hextech-black">{tone === 'ban' ? i + 1 : '!'}</span>
            <ChampIcon championKey={e.champion} size={32} />
            <span className="w-full truncate text-center text-[11px] font-semibold text-ink-hi">{championDisplayName(e.champion)}</span>
            {editing === e.champion
              ? <Input autoFocus defaultValue={e.note ?? ''} maxLength={LIBRARY_LIMITS.note} aria-label={t('draftLibrary.noteFor', { name: championDisplayName(e.champion) })} className="h-6 px-1 text-[10px]"
                onBlur={(ev) => { setEditing(null); onChange(list.map((x) => (x.champion === e.champion ? { ...x, note: ev.target.value.trim() || null } : x))) }}
                onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); if (ev.key === 'Escape') setEditing(null) }} />
              : canEdit
                ? <button type="button" onClick={() => setEditing(e.champion)} className={cn('w-full truncate text-center text-[10px] hover:text-ink-hi [@media(max-height:820px)]:hidden', e.note ? 'text-ink' : 'italic text-ink-low')}>{e.note || t('draftLibrary.addNote')}</button>
                : <span className="w-full truncate text-center text-[10px] text-ink [@media(max-height:820px)]:hidden" title={e.note ?? undefined}>{e.note ?? ''}</span>}
            {canEdit && (
              <button type="button" aria-label={t('draftLibrary.remove', { name: championDisplayName(e.champion) })} onClick={() => onChange(list.filter((x) => x.champion !== e.champion))}
                className="absolute right-0.5 top-0.5 hidden h-4 w-4 place-items-center rounded-sm bg-hextech-black/80 text-ink-low hover:text-hextech-red group-hover:grid group-focus-within:grid">
                <X aria-hidden className="h-3 w-3" />
              </button>
            )}
          </li>
        ))}
        {canEdit && list.length < max && (
          <li><button type="button" onClick={onAdd} aria-label={title} className="grid h-full min-h-[56px] w-full place-items-center rounded-md border border-dashed border-hextech-border text-ink-low hover:border-hextech-gold hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"><Plus aria-hidden className="h-4 w-4" /></button></li>
        )}
        {!canEdit && list.length === 0 && <li className="col-span-full py-3 text-xs text-ink-low">{t('draftLibrary.comps.nothing')}</li>}
      </ol>
    </section>
  )
}

/** The links of the selected pick: its kind, its linked lanes and the « va avec » checks, both ways. */
function LinksPanel({ comp, champion, canEdit, onKind, onLink }: {
  comp: Draft
  champion: string
  canEdit: boolean
  onKind: (k: PickKind) => void
  onLink: (other: string, on: boolean) => void
}) {
  const { t } = useTranslation()
  const picks = compPicks(comp)
  const me = picks.find((p) => p.champion === champion)!
  const [extraLanes, setExtraLanes] = useState<CompLane[]>([])
  useEffect(() => { setExtraLanes([]) }, [champion])
  const derived = linkedLanesOf(comp, champion)
  const lanes = COMP_LANES.filter((l) => l !== me.lane && (derived.includes(l) || extraLanes.includes(l)))
  const freeLanes = COMP_LANES.filter((l) => l !== me.lane && !lanes.includes(l))
  const name = championDisplayName(champion)
  const partners = partnersOf(comp, champion)
  const excluded = picks.filter((p) => lanes.includes(p.lane) && p.kind === 'situational' && !isLinked(comp, champion, p.champion))
  const laneName = (l: CompLane) => t(`draftLibrary.lanes.${l}`)
  const or = (l: string[]) => l.map(championDisplayName).join(t('draftLibrary.comps.or'))

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ChampIcon championKey={champion} size={44} />
        <div className="min-w-0">
          <h4 className="truncate font-display text-base font-bold uppercase tracking-wide text-ink-hi">{t('draftLibrary.comps.linksOf', { name })}</h4>
          <p className="text-xs text-ink-low">{t('draftLibrary.comps.inThisComp', { lane: laneName(me.lane) })}</p>
        </div>
      </div>
      <div role="radiogroup" aria-label={t('draftLibrary.comps.kind')} className="grid grid-cols-2 overflow-hidden rounded-md border border-hextech-border">
        {(['flex', 'situational'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={me.kind === k} disabled={!canEdit || (k === 'situational' && me.irreplaceable)}
            onClick={() => onKind(k)}
            className={cn('px-2 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:cursor-not-allowed',
              me.kind === k ? (k === 'flex' ? 'bg-hextech-green/15 text-hextech-green' : 'bg-series-orange/15 text-series-orange') : 'text-ink-low hover:text-ink-hi disabled:hover:text-ink-low')}>
            {t(`draftLibrary.pickKinds.${k}`)}
          </button>
        ))}
      </div>
      {me.irreplaceable && <p className="text-xs text-ink-low">{t('draftLibrary.comps.irreplaceableFlex')}</p>}

      {me.kind === 'flex'
        ? <p className="rounded-md border border-hextech-green/40 bg-hextech-green/5 px-3 py-2 text-xs text-ink">{t('draftLibrary.comps.flexExplain', { name })}</p>
        : (
          <>
            <p className="text-sm font-semibold text-ink-hi">{t('draftLibrary.comps.onlyWith', { name })}</p>
            {lanes.length === 0 && <p className="text-xs text-ink-low">{t('draftLibrary.comps.noLinkedLane')}</p>}
            {lanes.map((l) => {
              const there = picks.filter((p) => p.lane === l)
              const situational = there.filter((p) => p.kind === 'situational')
              const flex = there.filter((p) => p.kind === 'flex')
              return (
                <div key={l}>
                  <p className="mb-1 flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider text-hextech-gold"><RoleGlyph role={l} tone="gold" className="h-3.5 w-3.5" />{laneName(l)}</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {situational.map((p) => {
                      const on = isLinked(comp, champion, p.champion)
                      return (
                        <button key={p.champion} type="button" role="checkbox" aria-checked={on} disabled={!canEdit} onClick={() => onLink(p.champion, !on)}
                          className={cn('relative flex flex-col items-center gap-0.5 rounded-md border px-1 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                            on ? 'border-hextech-green bg-hextech-green/5' : 'border-hextech-border-dim opacity-70')}>
                          <span aria-hidden className={cn('absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-sm', on ? 'bg-hextech-green text-hextech-black' : 'bg-hextech-red/80 text-hextech-black')}>
                            {on ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                          </span>
                          <ChampIcon championKey={p.champion} size={34} />
                          <span className="w-full truncate text-center text-[11px] text-ink-hi">{championDisplayName(p.champion)}</span>
                        </button>
                      )
                    })}
                  </div>
                  {situational.length === 0 && <p className="text-xs text-ink-low">{t('draftLibrary.comps.noSituationalThere')}</p>}
                  {flex.length > 0 && <p className="mt-1 text-[11px] text-ink-low">{t('draftLibrary.comps.flexThere', { names: flex.map((p) => championDisplayName(p.champion)).join(', ') })}</p>}
                </div>
              )
            })}
            {canEdit && freeLanes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-ink-low">{t('draftLibrary.comps.linkLane')}</span>
                {freeLanes.map((l) => (
                  <button key={l} type="button" onClick={() => setExtraLanes((x) => [...x, l])}
                    className="rounded-sm border border-dashed border-hextech-border px-1.5 py-0.5 text-ink hover:border-hextech-gold hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">+ {laneName(l)}</button>
                ))}
              </div>
            )}
            {freeLanes.length > 0 && (
              <p className="flex items-center gap-2 rounded-md border border-hextech-border-dim px-2.5 py-2 text-xs text-ink">
                <Check aria-hidden className="h-3.5 w-3.5 shrink-0 text-hextech-green" />{t('draftLibrary.comps.freeLanes', { lanes: freeLanes.map(laneName).join(', ') })}
              </p>
            )}
            <div className="rounded-md border border-series-orange/50 bg-series-orange/5 px-3 py-2">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-series-orange">{t('draftLibrary.comps.inShort')}</p>
              <p className="text-sm font-semibold text-ink-hi">
                {partners.length
                  ? t('draftLibrary.comps.shortWith', { name, partners: or(partners) }) + (excluded.length ? t('draftLibrary.comps.shortNot', { names: or(excluded.map((p) => p.champion)) }) : '')
                  : t('draftLibrary.comps.shortNone', { name })}
              </p>
            </div>
          </>
        )}
      <p className="text-[11px] text-ink-low">{t('draftLibrary.comps.linksHint')}</p>
    </div>
  )
}

/** Nothing selected: the composition's links in short, and its note. */
function CompOverview({ comp, canEdit, onNote }: { comp: Draft; canEdit: boolean; onNote: (note: string | null) => void }) {
  const { t } = useTranslation()
  const lines = compPicks(comp).filter((p) => p.kind === 'situational' && p.links.length)
  const or = (l: string[]) => l.map(championDisplayName).join(t('draftLibrary.comps.or'))
  let body: ReactNode = <p className="text-xs text-ink-low">{t('draftLibrary.comps.noLinks')}</p>
  if (lines.length) body = <ul className="space-y-1 text-sm text-ink-hi">{lines.map((p) => <li key={p.champion}>{t('draftLibrary.comps.shortWith', { name: championDisplayName(p.champion), partners: or(p.links) })}</li>)}</ul>
  return (
    <div className="flex h-full flex-col gap-3">
      <h4 className="font-display text-base font-bold text-ink-hi">{t('draftLibrary.comps.overview')}</h4>
      <div className="rounded-md border border-series-orange/50 bg-series-orange/5 px-3 py-2">
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-series-orange">{t('draftLibrary.comps.inShort')}</p>
        {body}
      </div>
      <label className="flex min-h-0 flex-1 flex-col text-xs text-ink">
        <span className="mb-1 block font-semibold text-ink-hi">{t('draftLibrary.comps.note')}</span>
        {canEdit
          ? <textarea value={comp.note ?? ''} maxLength={LIBRARY_LIMITS.note} rows={3} onChange={(e) => onNote(e.target.value || null)}
            className="min-h-[72px] w-full flex-1 resize-none rounded-md border border-hextech-border-field bg-hextech-black/40 px-2 py-1.5 text-sm text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
          : <span className="block text-sm text-ink-hi">{comp.note || '—'}</span>}
      </label>
      <p className="text-[11px] text-ink-low">{t('draftLibrary.comps.overviewHint')}</p>
    </div>
  )
}
