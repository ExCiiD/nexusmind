import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChoiceRail } from '@/components/ui/game-controls'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useCollab } from '@/hooks/useCollab'
import { useToast } from '@/hooks/useToast'
import { fmtDate } from '@/lib/format'
import { VERDICTS, guideHost, skillPriority, verdictSpread, type MatchupRow, type RuneInfo } from '@/lib/matchupBoardCore'
import type { SharedBoard } from '@/lib/matchupShareCore'
import type { Group } from '@/lib/collab'
import { MatchupTile } from './MatchupTile'
import { RunePageStrip } from './RuneBits'
import { VERDICT_VAR } from './verdict'
import { IconText, SummonerPicksView } from './IconText'
import { ItemsView } from './ItemSlotPicker'

/**
 * « Équipe »: the boards the group's members shared (matchup_boards_shared, members only). Read-only: a board opens
 * as tiles, a tile as a sheet. The sharer can take their own board back.
 */
export function TeamBoards({ groups, nameOf, index }: { groups: Group[]; nameOf: (k: string) => string; index: Map<number, RuneInfo> }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { myUserId } = useCollab()
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '')
  const [boards, setBoards] = useState<SharedBoard[] | null>(null)
  const [open, setOpen] = useState<SharedBoard | null>(null)
  const [card, setCard] = useState<MatchupRow | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!groupId || !window.api?.matchupsShared) { setBoards([]); return }
    let alive = true
    setBoards(null)
    window.api.matchupsShared(groupId).then((b) => { if (alive) setBoards(b) }).catch(() => { if (alive) setBoards([]) })
    return () => { alive = false }
  }, [groupId, tick])

  const unshare = async (b: SharedBoard) => {
    await window.api?.matchupsUnshare?.(b.groupId, b.champion, b.lane).catch(() => toast({ title: t('matchups.share.failed'), variant: 'destructive' }))
    setOpen(null)
    setTick((x) => x + 1)
  }
  const pageById = useMemo(() => new Map((open?.pages ?? []).map((p) => [p.id, p])), [open])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="team-boards">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {open && <Button variant="ghost" size="sm" onClick={() => setOpen(null)}><ArrowLeft className="mr-1 h-4 w-4" />{t('matchups.team.back')}</Button>}
        {groups.length > 1 && !open && (
          <ChoiceRail size="sm" label={t('matchups.team.group')} value={groupId} onChange={setGroupId} options={groups.map((g) => ({ id: g.id, label: g.name }))} />
        )}
        <span className="text-xs text-ink-low">{t('matchups.team.hint')}</span>
      </div>
      {/* Audit beta.2: the frame hugs its boards (scrolls once they pass the height) instead of running full height for 3 cards. */}
      <div className="relative min-h-0 shrink overflow-y-auto rounded-xl border border-rule bg-surface/30 p-3">
        {boards === null ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : open ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <ChampIcon championKey={open.champion} size={40} />
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-ink-hi">{nameOf(open.champion)} · {t(`matchups.lanes.${open.lane}`)}</h2>
                <p className="text-xs text-ink-low">{t('matchups.team.by', { name: open.ownerName ?? '—', date: fmtDate(open.updatedAt) })}</p>
              </div>
              {open.ownerId === myUserId && (
                <Button size="sm" variant="destructive" className="ml-auto" onClick={() => void unshare(open)}><Trash2 className="mr-1 h-3.5 w-3.5" />{t('matchups.share.remove')}</Button>
              )}
            </div>
            <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(232px,1fr))]">
              {open.cards.map((r) => (
                <li key={r.id}><MatchupTile row={r} name={nameOf(r.opponent)} page={r.runePageId ? pageById.get(r.runePageId) : undefined} index={index} onOpen={() => setCard(r)} /></li>
              ))}
            </ul>
          </>
        ) : boards.length === 0 ? (
          <p className="text-sm text-ink-low">{t('matchups.team.none')}</p>
        ) : (
          <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(250px,1fr))]">
            {boards.map((b) => {
              const s = verdictSpread(b.cards)
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => setOpen(b)} className="flex w-full min-w-0 flex-col gap-2 rounded-lg border border-rule bg-surface/80 p-3 text-left hover:border-rule-strong hover:bg-raised/60" data-testid="team-board">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <ChampIcon championKey={b.champion} size={40} />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-bold text-ink-hi">{nameOf(b.champion)} · {t(`matchups.lanes.${b.lane}`)}</span>
                        <span className="truncate text-xs text-ink-low">{b.ownerName ?? '—'} · {t('matchups.cardsCount', { count: b.cards.length })}</span>
                      </span>
                    </span>
                    <span className="flex h-2 w-full overflow-hidden rounded-full bg-rule/60" aria-hidden>
                      {VERDICTS.map((v) => s[v] > 0 && <span key={v} style={{ flex: s[v], background: VERDICT_VAR[v] }} />)}
                      {s.none > 0 && <span style={{ flex: s.none }} className="bg-rule" />}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Dialog open={!!card} onOpenChange={(v) => { if (!v) setCard(null) }}>
        <DialogContent className="flex max-h-[88vh] max-w-2xl flex-col gap-3 overflow-y-auto" data-testid="matchup-read">
          {card && (
            <>
              <div className="flex items-center gap-3 pr-8">
                <ChampIcon championKey={card.opponent} size={40} />
                <div className="min-w-0">
                  <DialogTitle className="truncate text-lg font-bold text-ink-hi">{nameOf(card.opponent)}</DialogTitle>
                  <DialogDescription className="text-xs" style={{ color: card.verdict ? VERDICT_VAR[card.verdict] : undefined }}>
                    {card.verdict ? t(`matchups.verdicts.${card.verdict}`) : t('matchups.noVerdict')}
                  </DialogDescription>
                </div>
              </div>
              {card.content.recap && <p className="font-semibold text-ink-hi">{card.content.recap}</p>}
              {card.runePageId && pageById.get(card.runePageId) && <RunePageStrip page={pageById.get(card.runePageId)!} index={index} />}
              <ReadBlocks row={card} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ReadBlocks({ row }: { row: MatchupRow }) {
  const { t } = useTranslation()
  const c = row.content
  const block = (label: string, text: string) => (text.trim() ? (
    <section className="min-w-0"><h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</h4><p className="whitespace-pre-line text-sm text-ink">{text}</p></section>
  ) : null)
  const build = [c.build.start && `${t('matchups.field.build_start')} : ${c.build.start}`, c.build.core && `${t('matchups.field.build_core')} : ${c.build.core}`, c.build.situational && `${t('matchups.field.build_situational')} : ${c.build.situational}`].filter(Boolean).join('\n')
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {block(t('matchups.field.earlyPrio'), c.earlyPrio ? t(`matchups.edge.${c.earlyPrio}`) : '')}
      {block(t('matchups.field.lvl6'), [c.lvl6 ? t(`matchups.edge.${c.lvl6}`) : '', c.lvl6Note].filter(Boolean).join(' — '))}
      {c.summoners && <section className="min-w-0"><h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.summoners')}</h4><SummonerPicksView picks={c.summonerPicks} text={c.summoners} /></section>}
      {build && (
        <section className="min-w-0"><h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.tab.build')}</h4>
          {(['start', 'firstBack', 'core'] as const).filter((k) => c.buildItems[k].length || c.build[k]).map((k) => (
            <p key={k} className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0 text-xs text-ink-low">{t(`matchups.field.build_${k}`)}</span><ItemsView ids={c.buildItems[k]} text={c.build[k]} slot={k} /></p>
          ))}
          {c.build.situational && <p className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0 text-xs text-ink-low">{t('matchups.field.build_situational')}</span><IconText text={c.build.situational} kind="item" /></p>}
        </section>
      )}
      {block(t('matchups.field.trades'), c.trades)}
      {block(t('matchups.field.patterns'), c.patterns)}
      {block(t('matchups.tab.timings'), c.timings.map((x) => `${x.at} · ${t(`matchups.kind.${x.kind}`)} · ${t(`matchups.who.${x.who}`)}${x.note ? ` — ${x.note}` : ''}`).join('\n'))}
      {block(t('matchups.field.spells'), c.spells.map((s) => `${s.slot}${s.cd ? ` ${s.cd}` : ''}${s.note ? ` — ${s.note}` : ''}`).join('\n'))}
      {block(t('matchups.field.watch'), c.watch)}
      {block(t('matchups.field.abuse'), c.abuse)}
      {block(t('matchups.field.never'), c.never)}
      {block(t('matchups.field.general'), c.general)}
      {block(t('matchups.skill.title'), c.skillOrder.length ? `${skillPriority(c.skillOrder).join(' > ')} · ${c.skillOrder.join(' ')}` : '')}
      {c.guides.length > 0 && (
        <section className="min-w-0"><h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.guides.title')}</h4>
          <p className="flex flex-wrap gap-2 text-sm">{c.guides.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer noopener" className="text-link hover:underline">{guideHost(u)}</a>)}</p>
        </section>
      )}
    </div>
  )
}
