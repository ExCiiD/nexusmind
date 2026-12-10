import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChoiceRail, TogglePanel } from '@/components/ui/game-controls'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { groupPagesByKeystone, keystonesOf, type Lane, type RuneInfo, type RunePageRow, type RuneStyle } from '@/lib/matchupBoardCore'
import type { RuneImportResult } from '@/lib/matchups'
import { KeystoneRail, RunePageStrip } from './RuneBits'
import { RunePageEditor } from './RunePageEditor'

/** « Importer dans le client » result → toast. */
export function useRuneImport() {
  const { t } = useTranslation()
  const { toast } = useToast()
  return async (page: RunePageRow) => {
    const r: RuneImportResult = (await window.api?.runePagesImport?.(page.id).catch(() => 'refused' as const)) ?? 'refused'
    toast({ title: t(`matchups.import.${r}`, { name: page.name }), variant: r === 'ok' ? 'default' : 'destructive' })
  }
}

/**
 * The rune selector (DECISIONS 10/12): the keystones, grouped by style; one click shows every saved page that uses it,
 * with « Ajouter un build de runes ». Each page imports into the client on a click. The automatic import in champ
 * select is a setting, off by default.
 */
export function RunesPanel({ styles, index, pages, champion, lane, onPagesChange }: {
  styles: RuneStyle[]
  index: Map<number, RuneInfo>
  pages: RunePageRow[]
  champion: string | null
  lane: Lane
  onPagesChange: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const importPage = useRuneImport()
  const grouped = useMemo(() => groupPagesByKeystone(pages, styles), [pages, styles])
  const counts = useMemo(() => new Map(grouped.groups.map((g) => [g.keystone.id, g.pages.length])), [grouped])
  const [keystone, setKeystone] = useState<number | null>(null)
  const [editing, setEditing] = useState<RunePageRow | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [autoRunes, setAutoRunes] = useState<boolean | null>(null)
  const [liveWindow, setLiveWindow] = useState<'ask' | 'on' | 'off' | null>(null)
  const [deleting, setDeleting] = useState<RunePageRow | null>(null)
  const canImport = typeof window.api?.runePagesImport === 'function'

  useEffect(() => {
    let alive = true
    void window.api?.matchupsSettings?.().then((s) => { if (alive) { setAutoRunes(s.autoRunes); setLiveWindow(s.liveWindow ?? 'ask') } }).catch(() => {})
    return () => { alive = false }
  }, [])

  const shown = keystone == null ? [...grouped.groups.flatMap((g) => g.pages), ...grouped.orphans] : grouped.groups.find((g) => g.keystone.id === keystone)?.pages ?? []
  const ks = keystonesOf(styles).find((k) => k.id === keystone)
  const remove = async (p: RunePageRow) => {
    await window.api?.runePagesDelete?.(p.id).catch(() => toast({ title: t('matchups.runes.saveError'), variant: 'destructive' }))
    onPagesChange()
  }
  const setAuto = async (v: boolean) => {
    setAutoRunes(v)
    const s = await window.api?.matchupsSetSettings?.({ autoRunes: v }).catch(() => null)
    if (s) setAutoRunes(s.autoRunes)
  }
  const setLive = async (v: 'ask' | 'on' | 'off') => {
    setLiveWindow(v)
    const s = await window.api?.matchupsSetSettings?.({ liveWindow: v }).catch(() => null)
    if (s) setLiveWindow(s.liveWindow)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3" data-testid="runes-panel">
      <div className="shrink-0 rounded-xl border border-rule bg-surface/70 p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="gc-block-title">{t('matchups.runes.title')}</h3>
          <span className="text-xs text-ink-low">{t('matchups.runes.pickHint')}</span>
          <Button size="sm" className="ml-auto" onClick={() => { setEditing(null); setEditorOpen(true) }} data-testid="add-rune-page">
            <Plus className="mr-1 h-4 w-4" />{t('matchups.runes.add')}
          </Button>
        </div>
        <KeystoneRail styles={styles} index={index} selected={keystone} onSelect={setKeystone} counts={counts} />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative max-h-full min-h-0 self-start overflow-y-auto rounded-xl border border-rule bg-surface/40 p-3">
          <div className="mb-2 flex items-center gap-2">
            <h4 className="text-sm font-semibold text-ink-hi">{ks ? ks.name : t('matchups.runes.allPages')}</h4>
            <span className="text-xs text-ink-low">{t('matchups.runes.pagesCount', { count: shown.length })}</span>
          </div>
          {shown.length === 0 ? (
            <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-rule p-4 text-sm text-ink-low">
              {t('matchups.runes.none')}
              <Button size="sm" variant="outline" onClick={() => { setEditing(null); setEditorOpen(true) }}><Plus className="mr-1 h-4 w-4" />{t('matchups.runes.add')}</Button>
            </div>
          ) : (
            <ul className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(270px,1fr))]">
              {shown.map((p) => (
                <li key={p.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-rule bg-raised/40 p-2.5" data-testid="rune-page-card">
                  <div className="flex min-w-0 items-center gap-2">
                    {p.champion && <ChampIcon championKey={p.champion} size={22} />}
                    <span className="min-w-0 truncate text-sm font-semibold text-ink-hi">{p.name}</span>
                    {p.lane && <span className="rounded border border-rule px-1.5 text-[10px] font-semibold uppercase text-ink-low">{t(`matchups.lanes.${p.lane}`)}</span>}
                    <div className="ml-auto flex shrink-0 items-center">
                      <Button variant="ghost" size="icon" className="h-7 w-7" title={t('matchups.runes.edit')} aria-label={t('matchups.runes.edit')} onClick={() => { setEditing(p); setEditorOpen(true) }}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" title={t('matchups.runes.delete')} aria-label={t('matchups.runes.delete')} onClick={() => setDeleting(p)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </div>
                  <RunePageStrip page={p} index={index} />
                  {canImport && (
                    <Button size="sm" variant="outline" className="self-start" onClick={() => void importPage(p)} data-testid="import-rune-page">
                      <Download className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.import')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {canImport && autoRunes !== null && (
            <TogglePanel checked={autoRunes} onCheckedChange={(v) => void setAuto(v)} title={t('matchups.auto.title')} hint={t('matchups.auto.hint')} />
          )}
          {liveWindow !== null && typeof window.api?.matchupsLiveOpen === 'function' && (
            <div className="rounded-xl border border-rule bg-surface/40 p-3" data-testid="live-window-setting">
              <p className="text-sm font-semibold text-ink-hi">{t('matchups.live.settingTitle')}</p>
              <p className="mb-2 mt-0.5 text-xs text-ink-low">{t('matchups.live.settingHint')}</p>
              <ChoiceRail size="sm" label={t('matchups.live.settingTitle')} value={liveWindow} onChange={(v) => void setLive(v)}
                options={(['ask', 'on', 'off'] as const).map((id) => ({ id, label: t(`matchups.live.pref.${id}`) }))} />
              <Button size="sm" variant="outline" className="mt-2" onClick={() => void window.api.matchupsLiveOpen()}>{t('matchups.live.openNow')}</Button>
            </div>
          )}
          <div className={cn('rounded-xl border border-rule bg-surface/40 p-3 text-xs leading-relaxed text-ink-low')}>
            <p className="mb-1 font-semibold text-ink-hi">{t('matchups.auto.rulesTitle')}</p>
            <p>{t('matchups.auto.rules')}</p>
          </div>
        </aside>
      </div>

      <ConfirmDialog open={!!deleting} onOpenChange={(v) => { if (!v) setDeleting(null) }} destructive
        title={t('matchups.runes.deleteConfirm', { name: deleting?.name ?? '' })} description={t('matchups.runes.deleteHint')}
        confirmLabel={t('matchups.runes.delete')} onConfirm={() => { if (deleting) void remove(deleting); setDeleting(null) }} />
      <RunePageEditor open={editorOpen} onOpenChange={setEditorOpen} styles={styles} index={index} initial={editing}
        defaults={{ champion, lane, keystoneId: keystone }}
        onSaved={() => { onPagesChange(); toast({ title: t('matchups.runes.saved') }) }} />
    </div>
  )
}
