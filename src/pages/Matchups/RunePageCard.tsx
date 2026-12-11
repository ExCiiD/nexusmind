import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Download, GitBranch, Pencil, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { MATCHUP_LIMITS, variantDiff, type RuneInfo, type RunePageRow } from '@/lib/matchupBoardCore'
import { RunePageStrip } from './RuneBits'
import { useRuneImport } from './RunesPanel'

/**
 * A saved rune build (Chief 10/12, user feedback): rename it in place (click the name), « Modifier » (the rune editor,
 * prefilled), « Dupliquer », « Supprimer » (styled confirmation, by the parent), « Importer dans le client ».
 * A matchup variant is marked (« Variante vs Darius · fragments ») and can be « appliquée à tous les matchups ».
 */
export function RunePageCard({ page, base, index, onEdit, onDelete, onChanged, compact = false }: {
  page: RunePageRow
  /** The build this one varies, when it is a variant and the base still exists. */
  base: RunePageRow | null
  index: Map<number, RuneInfo>
  onEdit: (p: RunePageRow) => void
  onDelete: (p: RunePageRow) => void
  onChanged: () => void
  compact?: boolean
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const importPage = useRuneImport()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(page.name)
  const canImport = typeof window.api?.runePagesImport === 'function'
  const variant = !!page.baseId
  const diff = base ? variantDiff(base, page) : []

  const fields = (p: RunePageRow) => ({ name: p.name, champion: p.champion, lane: p.lane, primaryStyleId: p.primaryStyleId, subStyleId: p.subStyleId, perkIds: p.perkIds, note: p.note, baseId: p.baseId ?? null, opponent: p.opponent ?? null })
  const rename = async () => {
    setRenaming(false)
    const n = name.trim()
    if (!n || n === page.name || !window.api?.runePagesSave) { setName(page.name); return }
    await window.api.runePagesSave({ ...fields(page), name: n, id: page.id }).then(onChanged).catch(() => { setName(page.name); toast({ title: t('matchups.runes.saveError'), variant: 'destructive' }) })
  }
  const duplicate = async () => {
    await window.api?.runePagesSave?.({ ...fields(page), id: null, name: t('matchups.runes.copyName', { name: page.name }).slice(0, MATCHUP_LIMITS.runeName), baseId: null, opponent: null })
      .then(() => { onChanged(); toast({ title: t('matchups.runes.duplicated') }) }).catch(() => toast({ title: t('matchups.runes.saveError'), variant: 'destructive' }))
  }
  const applyAll = async () => {
    const ok = await window.api?.runePagesApplyVariant?.(page.id).catch(() => false)
    toast({ title: t(ok ? 'matchups.variant.applied' : 'matchups.runes.saveError', { name: base?.name ?? '' }), variant: ok ? 'default' : 'destructive' })
    onChanged()
  }

  return (
    <div className={cn('flex min-w-0 flex-col gap-2 rounded-lg border bg-raised/40 p-2.5', variant ? 'border-series-violet/60' : 'border-rule')}
      style={variant ? { boxShadow: 'inset 3px 0 0 var(--series-violet)' } : undefined} data-testid={variant ? 'rune-variant-card' : 'rune-page-card'}>
      <div className="flex min-w-0 items-center gap-2">
        {page.champion && <ChampIcon championKey={page.champion} size={22} />}
        {renaming ? (
          <form className="min-w-0 flex-1" onSubmit={(e) => { e.preventDefault(); void rename() }}>
            <Input autoFocus value={name} maxLength={MATCHUP_LIMITS.runeName} onChange={(e) => setName(e.target.value)} onBlur={() => void rename()}
              onKeyDown={(e) => { if (e.key === 'Escape') { setName(page.name); setRenaming(false) } }} aria-label={t('matchups.runes.rename')} className="h-7 text-sm font-semibold" />
          </form>
        ) : (
          <button type="button" onClick={() => setRenaming(true)} title={t('matchups.runes.rename')} className="min-w-0 truncate rounded px-0.5 text-left text-sm font-semibold text-ink-hi hover:bg-raised" data-testid="rune-page-name">
            {page.name}
          </button>
        )}
        {page.lane && !renaming && <span className="shrink-0 rounded border border-rule px-1.5 text-[10px] font-semibold uppercase text-ink-low">{t(`matchups.lanes.${page.lane}`)}</span>}
        <div className="ml-auto flex shrink-0 items-center">
          <Button variant="ghost" size="icon" className="h-7 w-7" title={t('matchups.runes.edit')} aria-label={t('matchups.runes.edit')} onClick={() => onEdit(page)} data-testid="rune-page-edit"><Pencil className="h-3.5 w-3.5" /></Button>
          {!variant && <Button variant="ghost" size="icon" className="h-7 w-7" title={t('matchups.runes.duplicate')} aria-label={t('matchups.runes.duplicate')} onClick={() => void duplicate()} data-testid="rune-page-duplicate"><Copy className="h-3.5 w-3.5" /></Button>}
          <Button variant="ghost" size="icon" className="h-7 w-7" title={t('matchups.runes.delete')} aria-label={t('matchups.runes.delete')} onClick={() => onDelete(page)}><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
      {variant && (
        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink" data-testid="variant-badge">
          <span className="flex items-center gap-1 rounded bg-series-violet/20 px-1.5 py-0.5 font-bold uppercase text-ink-hi"><GitBranch className="h-3 w-3" />{t('matchups.variant.badge')}</span>
          {page.opponent && <span className="flex items-center gap-1">vs <ChampIcon championKey={page.opponent} size={16} /></span>}
          {base && <span className="text-ink-low">{t('matchups.variant.of', { name: base.name })}{diff.length ? ` · ${diff.map((d) => t(`matchups.variant.part.${d}`)).join(', ')}` : ''}</span>}
        </p>
      )}
      <RunePageStrip page={page} index={index} compact={compact} />
      <div className="flex flex-wrap gap-1.5">
        {canImport && (
          <Button size="sm" variant="outline" onClick={() => void importPage(page)} data-testid="import-rune-page"><Download className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.import')}</Button>
        )}
        {variant && base && (
          <Button size="sm" variant="outline" onClick={() => void applyAll()} data-testid="variant-apply-all"><Upload className="mr-1 h-3.5 w-3.5" />{t('matchups.variant.applyAll')}</Button>
        )}
      </div>
    </div>
  )
}
