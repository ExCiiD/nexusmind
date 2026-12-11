import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChoiceRail } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import {
  LANES, SHARD_ROWS, runePageProblem, type Lane, type RuneInfo, type RunePageInput, type RunePageRow, type RuneStyle,
} from '@/lib/matchupBoardCore'
import { RuneIcon } from './RuneBits'

/**
 * « Ajouter un build de runes » (DECISIONS 10/12): the client's own layout — primary style, its keystone and one rune
 * per row; secondary style and two runes from two different rows; three shards. Checked by runePageProblem before saving.
 */
export function RunePageEditor({ open, onOpenChange, styles, index, initial, defaults, onSaved }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  styles: RuneStyle[]
  index: Map<number, RuneInfo>
  /** A saved page (edit), a variant seed (id null, baseId set: matchupBoardCore.variantOf), or null (new build). */
  initial: (RunePageInput & { id: string | null }) | null
  defaults: { champion: string | null; lane: Lane | null; keystoneId: number | null }
  onSaved: (p: RunePageRow) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [primary, setPrimary] = useState<number>(0)
  const [sub, setSub] = useState<number>(0)
  const [perks, setPerks] = useState<number[]>([])
  const [secondary, setSecondary] = useState<number[]>([])
  const [shards, setShards] = useState<number[]>([5008, 5008, 5011])
  const [scope, setScope] = useState<'champion' | 'any'>('champion')
  const [lane, setLane] = useState<Lane | 'any'>('any')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open || styles.length === 0) return
    if (initial) {
      const [k, a, b, c, s1, s2, ...sh] = initial.perkIds
      setName(initial.name); setPrimary(initial.primaryStyleId); setSub(initial.subStyleId)
      setPerks([k, a, b, c]); setSecondary([s1, s2]); setShards(sh)
      setScope(initial.champion ? 'champion' : 'any'); setLane(initial.lane ?? 'any')
      return
    }
    const ks = defaults.keystoneId
    const style = styles.find((s) => s.slots[0].some((r) => r.id === ks)) ?? styles[0]
    setName(''); setPrimary(style.id); setSub(styles.find((s) => s.id !== style.id)?.id ?? 0)
    setPerks([ks && style.slots[0].some((r) => r.id === ks) ? ks : style.slots[0][0].id, 0, 0, 0]); setSecondary([]); setShards([5008, 5008, 5011])
    setScope(defaults.champion ? 'champion' : 'any'); setLane(defaults.lane ?? 'any')
  }, [open, initial, styles, defaults.keystoneId, defaults.champion, defaults.lane])

  const prim = styles.find((s) => s.id === primary)
  const secStyle = styles.find((s) => s.id === sub)
  const pickPrimary = (id: number) => {
    const s = styles.find((x) => x.id === id)
    if (!s) return
    setPrimary(id); setPerks([s.slots[0][0].id, 0, 0, 0])
    if (sub === id) { setSub(styles.find((x) => x.id !== id)?.id ?? 0); setSecondary([]) }
  }
  const pickSecondary = (id: number) => {
    const slotOf = (rid: number) => secStyle?.slots.findIndex((sl, i) => i > 0 && sl.some((r) => r.id === rid)) ?? -1
    const row = slotOf(id)
    // Two runes from two different rows: a rune of a row already used replaces it; a third one drops the oldest.
    const kept = secondary.filter((r) => slotOf(r) !== row)
    setSecondary([...kept, id].slice(-2))
  }

  const input: RunePageInput = useMemo(() => ({
    name, champion: scope === 'champion' ? defaults.champion : null, lane: lane === 'any' ? null : lane,
    primaryStyleId: primary, subStyleId: sub, perkIds: [...perks, ...secondary, ...shards], note: initial?.note ?? '',
    // A variant keeps its link to the build it varies and to its matchup.
    baseId: initial?.baseId ?? null, opponent: initial?.opponent ?? null,
  }), [name, scope, defaults.champion, lane, primary, sub, perks, secondary, shards, initial])
  const problem = styles.length ? runePageProblem(input, styles) : 'styles'

  const save = async () => {
    if (problem || !window.api?.runePagesSave) return
    setBusy(true)
    try {
      const saved = await window.api.runePagesSave({ ...input, id: initial?.id ?? null })
      onSaved(saved)
      onOpenChange(false)
    } catch {
      toast({ title: t('matchups.runes.saveError'), variant: 'destructive' })
    } finally { setBusy(false) }
  }

  const runeBtn = (r: RuneInfo, on: boolean, onClick: () => void, size = 30) => (
    <button key={r.id} type="button" role="radio" aria-checked={on} title={r.name} onClick={onClick}
      className={cn('rounded-full p-0.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-link', on ? 'bg-brand/25 ring-2 ring-brand' : 'hover:bg-raised')}>
      <RuneIcon id={r.id} index={index} size={size} dim={!on} />
    </button>
  )
  const styleRail = (value: number, onPick: (id: number) => void, exclude?: number) => (
    <div className="flex gap-1.5" role="radiogroup">
      {styles.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} title={s.name} disabled={s.id === exclude}
          onClick={() => onPick(s.id)}
          className={cn('rounded-md border px-1.5 py-1 disabled:opacity-25', value === s.id ? 'border-brand bg-brand/15' : 'border-rule hover:bg-raised')}>
          <RuneIcon id={s.id} index={index} size={22} />
        </button>
      ))}
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl gap-3 overflow-y-auto" data-testid="rune-page-editor">
        <DialogTitle className="t-section">{initial?.baseId ? (initial.id ? t('matchups.variant.editTitle') : t('matchups.variant.newTitle')) : initial?.id ? t('matchups.runes.editTitle') : t('matchups.runes.addTitle')}</DialogTitle>
        <DialogDescription className="text-xs text-ink-low">{t('matchups.runes.editHint')}</DialogDescription>
        {styles.length === 0 ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <section className="rounded-lg border border-rule bg-surface/60 p-3">
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.runes.primary')}</h4>
                {styleRail(primary, pickPrimary)}
                {prim && prim.slots.map((sl, i) => (
                  <div key={i} className={cn('mt-2 flex flex-wrap gap-1', i === 0 && 'border-b border-rule pb-2')} role="radiogroup" aria-label={i === 0 ? t('matchups.runes.keystone') : t('matchups.runes.row', { n: i })}>
                    {sl.map((r) => runeBtn(r, perks[i] === r.id, () => setPerks((p) => p.map((x, j) => (j === i ? r.id : x))), i === 0 ? 38 : 28))}
                  </div>
                ))}
              </section>
              <section className="rounded-lg border border-rule bg-surface/60 p-3">
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.runes.secondary')}</h4>
                {styleRail(sub, (id) => { setSub(id); setSecondary([]) }, primary)}
                {secStyle && secStyle.slots.slice(1).map((sl, i) => (
                  <div key={i} className="mt-2 flex flex-wrap gap-1" role="radiogroup" aria-label={t('matchups.runes.row', { n: i + 1 })}>
                    {sl.map((r) => runeBtn(r, secondary.includes(r.id), () => pickSecondary(r.id), 28))}
                  </div>
                ))}
                <h4 className="mb-1 mt-3 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.runes.shards')}</h4>
                {SHARD_ROWS.map((row, i) => (
                  <div key={i} className="mt-1 flex gap-1" role="radiogroup" aria-label={t('matchups.runes.shardRow', { n: i + 1 })}>
                    {row.map((id, j) => (
                      <button key={`${id}-${j}`} type="button" role="radio" aria-checked={shards[i] === id} onClick={() => setShards((s) => s.map((x, k) => (k === i ? id : x)))}
                        className={cn('rounded-full p-0.5', shards[i] === id ? 'bg-brand/25 ring-2 ring-brand' : 'hover:bg-raised')}>
                        <RuneIcon id={id} index={index} size={20} dim={shards[i] !== id} />
                      </button>
                    ))}
                  </div>
                ))}
              </section>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[200px] flex-1 text-xs text-ink-low">
                {t('matchups.runes.name')}
                <Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('matchups.runes.namePlaceholder')} className="mt-1" />
              </label>
              {/* Audit beta.2: a variant belongs to its matchup, so its champion and lane are fixed (no choice shown). */}
              {!initial?.baseId && defaults.champion && (
                <ChoiceRail size="sm" label={t('matchups.runes.scope')} value={scope} onChange={setScope}
                  options={[{ id: 'champion', label: t('matchups.runes.scopeChampion', { name: defaults.champion }) }, { id: 'any', label: t('matchups.runes.scopeAny') }]} />
              )}
              {!initial?.baseId && (
                <ChoiceRail size="sm" label={t('matchups.lane')} value={lane} onChange={setLane}
                  options={[{ id: 'any', label: t('matchups.anyLane') }, ...LANES.map((l) => ({ id: l, label: t(`matchups.lanes.${l}`) }))]} />
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              {problem && <span className="mr-auto text-xs text-ink-low" role="status">{t(`matchups.runes.problem.${problem}`)}</span>}
              <Button variant="ghost" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
              <Button onClick={() => void save()} disabled={!!problem || busy} data-testid="rune-page-save">
                {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t('matchups.runes.save')}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
