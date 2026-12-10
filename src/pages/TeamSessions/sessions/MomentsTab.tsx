/**
 * Lot 20 « À revoir » (46-sessions-coach-2-a-revoir, joueur-2-a-revoir): every moment of the filtered sessions — our
 * deaths before 14:00 and isolated deaths (players' events), fights won without conversion, objectives lost (setup,
 * with the crossmap verdict) — straight from Engine's figures. Filters: Session (menu, with its moments and games),
 * Partie (G1, G2… greyed until a session is picked), Joueur (menu; « Toi » for a player), Moment (the 4 kinds with
 * their counts). Each line has « ▶ Revoir » at the exact timer; the chosen moment shows on the minimap with what
 * Engine read, « Revoir à 12:30 » and, for the coach, « Ajouter à l'ordre du jour ».
 * 05/12: « Ce n'est pas un moment à revoir » removes a moment the engine got wrong, for the whole group, with an optional
 * reason kept for calibration (dismissals.ts); the toast that follows offers « Annuler ».
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { ToastAction } from '@/components/ui/toast'
import { DismissMomentDialog } from './DismissMomentDialog'
import { MiniMap } from '@/components/MicroReview/MiniMap'
import { BARON_PIT, DRAGON_PIT, type Point } from '@/lib/microReview/geometry'
import { Choice, MenuFilter, MomentLine, Panel, RevoirButton, lostLanes, lostWhy, momentTone, useMomentLabel } from './sessionsUi'
import { MOMENT_KINDS, clockOf, filterMoments, lostFightsMissing, type Moment, type MomentKind } from './sessionsView'
import { addToNextAgenda } from './useSessionsData'
import type { SessionsCtx } from './sessionsCtx'
import { LineArt } from '@/components/art/LineArt'

/** The tab's filters, in the URL (`?tab=moments&ms=<session>&g=2&p=<member>&k=isolated,early&m=<moment>`). */
export function useMomentParams(ctx: SessionsCtx) {
  const [params, setParams] = useSearchParams()
  const session = params.get('ms')
  const gameRaw = Number(params.get('g'))
  const game = session && Number.isInteger(gameRaw) && gameRaw > 0 ? gameRaw : null
  // A player opens on « Toi » (révision: « Le filtre À revoir est réglé sur Toi »); « all » shows everyone.
  const rawPlayer = params.get('p')
  const player = rawPlayer === 'all' ? null : rawPlayer ?? (!ctx.isStaff && ctx.me ? ctx.me : null)
  const kRaw = params.get('k')
  const kinds = new Set<MomentKind>(kRaw ? kRaw.split(',').filter((k): k is MomentKind => (MOMENT_KINDS as readonly string[]).includes(k)) : MOMENT_KINDS)
  const set = (patch: Record<string, string | null>) => setParams((cur) => {
    const n = new URLSearchParams(cur)
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') n.delete(k); else n.set(k, v) }
    return n
  }, { replace: true })
  return {
    session, game, player, kinds, selected: params.get('m'),
    setSession: (id: string | null) => set({ ms: id, g: null, m: null }),
    setGame: (g: number | null) => set({ g: g == null ? null : String(g), m: null }),
    setPlayer: (p: string | null) => {
      const def = !ctx.isStaff && ctx.me ? ctx.me : null
      set({ p: p === def ? null : p ?? 'all', m: null })
    },
    toggleKind: (k: MomentKind) => {
      const next = new Set(kinds)
      if (next.has(k)) next.delete(k); else next.add(k)
      if (next.size === 0) return
      set({ k: next.size === MOMENT_KINDS.length ? null : [...next].join(','), m: null })
    },
    select: (id: string) => set({ m: id }),
    /** Cyber D2 (staff): « Retirés », the removed moments, each with « Remettre ». */
    removedView: params.get('rm') === '1',
    setRemovedView: (on: boolean) => set({ rm: on ? '1' : null, m: null }),
  }
}

/** Session and Partie, in the page's filter bar (row 1 of the mockup). */
export function MomentsBarFilters({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  const f = useMomentParams(ctx)
  const sessions = useMemo(() => {
    const count = new Map<string, number>()
    for (const m of ctx.moments) count.set(m.sessionId, (count.get(m.sessionId) ?? 0) + 1)
    return [...(ctx.review?.sessions ?? [])].sort((a, b) => (b.startsAt ?? 0) - (a.startsAt ?? 0))
      .map((s) => ({ id: s.id, label: ctx.sessionShort(s.id) || s.title || s.id, meta: `${count.get(s.id) ?? 0} · ${Array.from({ length: s.games }, (_, i) => `G${i + 1}`).join(' ')}` }))
  }, [ctx])
  const games = ctx.review?.sessions.find((s) => s.id === f.session)?.games ?? 3
  return (
    <>
      <MenuFilter label={t('sessionsPage.moments.session')} value={f.session ?? 'all'} wide
        options={[{ id: 'all', label: t('sessionsPage.moments.allSessions'), meta: t('sessionsPage.moments.count', { count: ctx.moments.length }) }, ...sessions]}
        onChange={(v) => f.setSession(v === 'all' ? null : v)} footer={t('sessionsPage.moments.sessionHint')} />
      <span className="flex items-center gap-1.5">
        <span className="text-[12px] text-ink-low">{t('sessionsPage.moments.game')}</span>
        <Choice label={t('sessionsPage.moments.game')} value={f.game ?? 0}
          options={[{ id: 0, label: t('sessionsPage.moments.allGames') }, ...Array.from({ length: Math.max(1, games) }, (_, i) => ({ id: i + 1, label: `G${i + 1}`, disabled: !f.session }))]}
          onChange={(v) => f.setGame(v === 0 ? null : v)} />
      </span>
    </>
  )
}

export function MomentsTab({ ctx }: { ctx: SessionsCtx }) {
  const { t } = useTranslation()
  const f = useMomentParams(ctx)
  const label = useMomentLabel()
  const removedIds = useMemo(() => new Map((ctx.dismissals?.removed ?? []).map((r) => [r.moment.id, r.id] as const)), [ctx.dismissals?.removed])
  const showRemoved = f.removedView && !!ctx.dismissals?.restore
  const source = useMemo(() => (showRemoved ? (ctx.dismissals?.removed ?? []).map((r) => r.moment) : ctx.moments), [showRemoved, ctx.dismissals?.removed, ctx.moments])
  const base = useMemo(() => filterMoments(source, { sessionId: f.session, gameIndex: f.game, player: f.player, kinds: new Set(MOMENT_KINDS) }), [source, f.session, f.game, f.player])
  const list = useMemo(() => base.filter((m) => f.kinds.has(m.kind)), [base, f.kinds])
  const selected = list.find((m) => m.id === f.selected) ?? list[0] ?? null
  const players = useMemo(() => {
    const seen = new Map<string, string>()
    for (const p of ctx.review?.players ?? []) seen.set(p.memberId, p.memberId === ctx.me ? t('sessionsPage.you') : p.displayName)
    return [...seen].map(([id, name]) => ({ id, label: name }))
  }, [ctx.review, ctx.me, t])
  const sessionsCount = new Set(list.map((m) => m.sessionId)).size
  const who = (m: Moment) => (m.memberId == null ? t('sessionsPage.team') : m.memberId === ctx.me ? t('sessionsPage.you') : m.playerName ?? '—')
  // 05/12: the detail column is as wide as the minimap needs to fill its height (a square), between 19 rem and 55 % of the
  // row; the list takes the rest. No empty band around the map, none at the right of the page.
  const grid = useRef<HTMLDivElement>(null)
  const [want, setWant] = useState<number | null>(null)
  const [gridW, setGridW] = useState(0)
  useLayoutEffect(() => {
    const el = grid.current
    if (!el) return
    const ro = new ResizeObserver(() => setGridW(el.clientWidth))
    ro.observe(el)
    setGridW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  // 05/12: games whose summary predates the lost-fights block: their fights are unknown, not zero.
  const missing = lostFightsMissing(ctx.review, f.session)
  const side = want && gridW ? Math.round(Math.min(gridW * 0.55, Math.max(304, want))) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="sessions-moments">
      <div className="flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2">
        <MenuFilter label={t('sessionsPage.moments.player')} value={f.player ?? 'all'}
          options={[{ id: 'all', label: t('sessionsPage.moments.everyone') }, { id: 'team', label: t('sessionsPage.team') }, ...players]}
          onChange={(v) => f.setPlayer(v === 'all' ? null : v)} />
        {/* 05/12: the pills flow on the Joueur line (6 kinds now): one line less at 1024. */}
        <span className="contents" role="group" aria-label={t('sessionsPage.moments.kind')}>
          <span className="ml-2.5 text-[12px] text-ink-low">{t('sessionsPage.moments.kind')}</span>
          {MOMENT_KINDS.map((k) => {
            const on = f.kinds.has(k)
            const n = base.filter((m) => m.kind === k).length
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => f.toggleKind(k)}
                className={cn('h-7 rounded-full border px-2.5 text-[12px] font-medium', on ? 'border-brand text-ink-hi' : 'border-rule-strong text-ink-low hover:text-ink')}>
                {t(`sessionsPage.kinds.${k}`)} · {n}
              </button>
            )
          })}
          {ctx.dismissals?.restore && (ctx.dismissals.removed.length > 0 || showRemoved) && (
            <button type="button" aria-pressed={showRemoved} onClick={() => f.setRemovedView(!showRemoved)} data-testid="moments-removed-toggle"
              title={t('sessionsPage.dismiss.removedHint')}
              className={cn('h-7 rounded-full border border-dashed px-2.5 text-[12px] font-medium', showRemoved ? 'border-brand text-ink-hi' : 'border-rule-strong text-ink-low hover:text-ink')}>
              {t('sessionsPage.dismiss.removed', { count: ctx.dismissals.removed.length })}
            </button>
          )}
          {missing > 0 && (
            <span className="text-[12px] text-ink-low" title={t('sessionsPage.moments.reextractHint')}>
              {t('sessionsPage.moments.reextract', { count: missing })}
            </span>
          )}
        </span>
      </div>
      <div ref={grid} className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_var(--moment-side)]"
        style={{ ['--moment-side' as string]: side ? `${side}px` : 'minmax(19rem,0.6fr)' }}>
        <Panel title={t('sessionsPage.moments.title')} meta={t('sessionsPage.moments.meta', { count: list.length, sessions: sessionsCount })} testId="moments-list" className="min-h-[24rem] lg:min-h-0">
          {ctx.reviewLoading && ctx.moments.length === 0 ? <p className="text-[13px] text-ink-low">{t('sessionsPage.loading')}</p>
            : list.length === 0 ? <div className="flex flex-col items-center gap-2 py-6 text-center"><LineArt id="empty-moments" size={96} /><p className="text-[13px] text-ink-low">{t('sessionsPage.moments.none')}</p></div> : (
            <div className="relative max-h-[28rem] min-h-0 flex-1 overflow-y-auto pr-1 lg:max-h-none">
              {list.map((m) => (
                <MomentLine key={m.id} m={m} recordingId={ctx.recordings[m.gameId]} where={`${ctx.sessionShort(m.sessionId)} · G${m.gameIndex}`} who={who(m)}
                  selected={m.id === selected?.id} onSelect={() => f.select(m.id)} />
              ))}
            </div>
          )}
        </Panel>
        {selected ? <MomentCard ctx={ctx} m={selected} title={`${who(selected)} · ${label(selected)}`} onWidth={setWant} removedId={showRemoved ? removedIds.get(selected.id) ?? null : null} /> : <Panel title={t('sessionsPage.moments.pick')}><p className="text-[13px] text-ink-low">—</p></Panel>}
      </div>
    </div>
  )
}

/** Where the moment shows on the map: the death's position, the objective's pit, nothing for a fight (Engine gives no spot). */
function pointOf(m: Moment): Point | null {
  if (m.death && m.death.x != null && m.death.y != null) return { x: m.death.x, y: m.death.y }
  if (m.lost && m.lost.x != null && m.lost.y != null) return { x: m.lost.x, y: m.lost.y }
  if (m.objective) return m.objective.kind === 'dragon' || m.objective.kind === 'elder' ? DRAGON_PIT : BARON_PIT
  return null
}

/** The minimap's box: the card's width that makes the map (a square, 8 px inside the box) as tall as the box. */
function useSquareWidth(onWidth?: (w: number) => void) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    const card = el?.closest('[data-testid="moment-card"]') as HTMLElement | null
    if (!el || !card || !onWidth) return
    const measure = () => {
      const square = el.clientHeight - 16
      if (square > 0) onWidth(card.offsetWidth - el.clientWidth + square + 16)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [onWidth])
  return box
}

function MomentCard({ ctx, m, title, onWidth, removedId = null }: { ctx: SessionsCtx; m: Moment; title: string; onWidth?: (w: number) => void; removedId?: string | null }) {
  const { t } = useTranslation()
  const mapBox = useSquareWidth(onWidth)
  const { toast } = useToast()
  const [adding, setAdding] = useState(false)
  const [dismissing, setDismissing] = useState(false)
  const canDismiss = !removedId && !!ctx.dismissals?.can(m)
  const [restoring, setRestoring] = useState(false)
  const restore = async () => {
    const call = ctx.dismissals?.restore
    if (!removedId || !call) return
    setRestoring(true)
    const ok = await call(removedId)
    setRestoring(false)
    toast(ok ? { title: t('sessionsPage.dismiss.restored') } : { title: t('sessionsPage.dismiss.restoreFailed'), variant: 'destructive' })
  }
  const where = `${ctx.sessionShort(m.sessionId)} · G${m.gameIndex} · ${clockOf(m.atSec)}`
  const point = pointOf(m)
  const rows: Array<[string, string]> = []
  if (m.death) {
    const d = m.death
    rows.push([t('sessionsPage.card.killedBy'), d.killer ? (d.assisters > 0 ? `${d.killer} + ${d.assisters}` : d.killer) : t('playerSheet.executed')])
    rows.push([t('sessionsPage.card.zone'), d.zone ? t(`playerSheet.zone.${d.zone}`) : t('playerSheet.zoneUnknown')])
    rows.push([t('sessionsPage.card.reading'), d.reason ? t(`teamCollective.deathReason.${d.reason}`) : '—'])
    rows.push([t('sessionsPage.card.phase'), d.early ? t('sessionsPage.card.before14') : t('sessionsPage.card.after14')])
  }
  if (m.lost) {
    const l = m.lost
    rows.push([t('sessionsPage.card.lanes'), l.lanes.length ? lostLanes(l.lanes) : '—'])
    rows.push([t('sessionsPage.card.balance'), t('sessionsPage.detail.fight', { kills: l.kills, deaths: l.deaths })])
    rows.push([t('sessionsPage.card.players'), t('sessionsPage.card.playersValue', { ours: l.involvedOurs, theirs: l.involvedTheirs })])
    rows.push([t('sessionsPage.card.lostBy'), lostWhy(t, l)])
  }
  if (m.fight) {
    rows.push([t('sessionsPage.card.fight'), t('sessionsPage.detail.fight', { kills: m.fight.kills, deaths: m.fight.deaths })])
    rows.push([t('sessionsPage.card.after'), t('sessionsPage.card.nothingTaken')])
    if (m.fight.enemyCampsTaken != null) rows.push([t('sessionsPage.card.camps'), String(m.fight.enemyCampsTaken)])
  }
  if (m.objective) {
    const o = m.objective
    rows.push([t('sessionsPage.card.objective'), t(`sessionsPage.objective.${o.kind}`)])
    rows.push([t('sessionsPage.card.wards'), o.wardsKnown === true ? t('sessionsPage.card.wardsValue', { placed: o.wardsPlaced ?? 0, cleared: o.wardsCleared ?? 0 }) : '—'])
    if (o.prio?.side && o.prio?.mid) rows.push([t('sessionsPage.card.prio'), `${t(`sessionsPage.prio.${o.prio.side.state}`)} · ${t('sessionsPage.card.mid')} ${t(`sessionsPage.prio.${o.prio.mid.state}`)}`])
    rows.push([t('sessionsPage.card.crossmap'), o.verdict ? t(`sessionsPage.verdict.${o.verdict}`) : '—'])
  }
  const add = async () => {
    setAdding(true)
    const r = await addToNextAgenda(ctx.groupId, `${title} · ${where}`)
    setAdding(false)
    if (r.ok) toast({ title: t('sessionsPage.card.added', { title: r.title }) })
    else toast({ title: t(`sessionsPage.card.addFailed.${r.reason}`), variant: r.reason === 'noSession' ? undefined : 'destructive' })
  }
  const dismiss = async (reason: string): Promise<string | null> => {
    const d = ctx.dismissals
    if (!d) return t('sessionsPage.dismiss.unavailable')
    const r = await d.dismiss(m, reason)
    if (!r.ok) return t(`sessionsPage.dismiss.${r.reason}`)
    const undoId = r.undoable ? r.id : null
    toast({
      title: t('sessionsPage.dismiss.done'),
      description: `${title} · ${where}`,
      action: undoId ? (
        <ToastAction altText={t('sessionsPage.dismiss.undo')} data-testid="dismiss-undo" onClick={() => {
          void d.undo(undoId).then((ok) => { if (!ok) toast({ title: t('sessionsPage.dismiss.undoFailed'), variant: 'destructive' }) })
        }}>
          {t('sessionsPage.dismiss.undo')}
        </ToastAction>
      ) : undefined,
    })
    return null
  }
  return (
    <Panel title={title} meta={where} testId="moment-card" className="min-h-[26rem] lg:min-h-0">
      <div ref={mapBox} className="relative min-h-[12rem] flex-1 lg:min-h-[8rem] overflow-hidden rounded-md border border-rule">
        <div className="absolute inset-0 flex items-center justify-center p-2">
          <div className="aspect-square h-full max-h-full max-w-full"><MiniMap position={point} team={m.side === 'red' ? 200 : 100} /></div>
        </div>
        <p className="absolute bottom-1.5 left-2 rounded bg-ground/80 px-1.5 text-[12px] text-ink">{clockOf(m.atSec)} · {t(point ? 'sessionsPage.card.mapRead' : 'sessionsPage.card.mapNone')}</p>
      </div>
      <dl className="mt-2 shrink-0">
        {rows.map(([k, v]) => (
          <div key={k} className="flex h-7 items-center justify-between gap-3 border-b border-rule/70 text-[13px]">
            <dt className="text-ink-low">{k}</dt><dd className={cn('truncate font-semibold text-ink-hi', k === t('sessionsPage.card.crossmap') && m.objective?.verdict === 'no-trade' && momentTone('objective'))}>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2.5 flex shrink-0 flex-wrap gap-2">
        <RevoirButton recordingId={ctx.recordings[m.gameId]} seekSec={m.seekSec} primary className="h-8 px-3 text-[13px]" label={t('sessionsPage.card.revoirAt', { clock: clockOf(m.seekSec) })} />
        {ctx.isCoach && (
          <button type="button" onClick={() => { void add() }} disabled={adding} className="h-8 rounded-md border border-brand/70 px-3 text-[13px] font-medium text-ink-hi hover:bg-brand/10 disabled:opacity-50">
            {t('sessionsPage.card.addToAgenda')}
          </button>
        )}
        {removedId && (
          <button type="button" onClick={() => { void restore() }} disabled={restoring} data-testid="moment-restore"
            className="ml-auto h-8 rounded-md border border-brand/70 px-3 text-[13px] font-medium text-ink-hi hover:bg-brand/10 disabled:opacity-50">
            {t('sessionsPage.dismiss.restore')}
          </button>
        )}
        {canDismiss && (
          <button type="button" onClick={() => setDismissing(true)} data-testid="moment-dismiss" title={t('sessionsPage.dismiss.buttonHint')}
            aria-label={t('sessionsPage.dismiss.button')}
            className="ml-auto h-8 rounded-md border border-rule-strong px-3 text-[13px] font-medium text-ink-low hover:border-hextech-red/70 hover:text-ink-hi">
            {/* Audit v2: under 1280 px the card is ~280 px wide: the short label keeps the actions on two rows. */}
            <span className="xl:hidden">{t('sessionsPage.dismiss.buttonShort')}</span><span className="hidden xl:inline">{t('sessionsPage.dismiss.button')}</span>
          </button>
        )}
      </div>
      <DismissMomentDialog open={dismissing} title={title} where={where} onConfirm={dismiss} onClose={() => setDismissing(false)} />
    </Panel>
  )
}
