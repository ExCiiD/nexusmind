import { useTranslation } from 'react-i18next'
import { ChampName } from '@/components/ChampName'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { PlayerStatsSheet } from '@/lib/playerStatsSheetCore'
import type { PlayerGameStats, PlayerSessionStats } from '@/pages/TeamSessions/historyContract'
import { nf } from '@/lib/format'
import { PlayerRadar } from './PlayerRadar'

/** Layout audit 02/12 (docs/audits/LAYOUT_ESPACE_02-12.md): a card is padded 12 × 14 and as tall as its content. */
export const panel = 'min-w-0 rounded-lg border border-hextech-border-dim bg-hextech-dark/50 px-3.5 py-3'
export const num = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? '—' : nf(v, d))
export const kfmt = (n: number | null | undefined) => (n == null ? '—' : Math.abs(n) >= 1000 ? `${nf((n / 1000), 1)}k` : String(Math.round(n)))
export const signed = (v: number | null, f: (n: number) => string = kfmt, suffix = '') => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${f(Math.abs(v))}${suffix}`)
export const tone = (v: number | null) => (v == null || v === 0 ? 'text-hextech-text-dim' : v > 0 ? 'text-hextech-green' : 'text-hextech-red')

export type IndivState = 'loading' | 'ready' | 'unavailable' | 'error'

/** A card: a 24 px header (condensed capitals, a detail on the same line, controls at the right), then its content. */
export function Section({ title, detail, children, right, className }: { title: string; detail?: React.ReactNode; children: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <section className={cn(panel, 'space-y-2', className)} aria-label={title}>
      <div className="flex min-h-6 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{title}</h3>
        {detail != null && detail !== false && <span className="text-xs text-ink-low">{detail}</span>}
        {right && <div className="ml-auto flex items-center gap-1.5">{typeof right === 'string' ? <span className="text-xs text-ink-low">{right}</span> : right}</div>}
      </div>
      {children}
    </section>
  )
}

/**
 * Key-value rows (28 px) over 1 to 3 columns, in place of value boxes. A value that is unknown (null) gets no row: it goes in
 * one « Sans donnée : … » line, and the rows listed in `zero` with a 0 go in « À zéro : … ».
 */
/** `dense` (03/12, player sheet under 1280 px): one line per stat, the label cut rather than wrapped. */
export function KeyValues({ items, cols = 3, zeroKeys, dense = false }: { items: Array<{ key: string; label: string; value: string | null; tone?: string; zero?: boolean }>; cols?: 1 | 2 | 3; zeroKeys?: boolean; dense?: boolean }) {
  const { t } = useTranslation()
  const shown = items.filter((x) => x.value != null && !(zeroKeys && x.zero))
  const none = items.filter((x) => x.value == null)
  const zero = zeroKeys ? items.filter((x) => x.value != null && x.zero) : []
  return (
    <>
      {shown.length > 0 && (
        <dl className={cn('grid gap-x-6', cols === 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : cols === 2 ? 'sm:grid-cols-2' : '')}>
          {shown.map((x) => (
            <div key={x.key} className={cn('flex min-h-7 items-center justify-between gap-3 border-b border-hextech-border-dim/60 py-1', dense ? 'gap-2 text-[12.5px]' : 'text-[13px]')}>
              <dt className={cn('text-ink', dense && 'min-w-0 truncate whitespace-nowrap')} title={dense ? x.label : undefined}>{x.label}</dt>
              <dd className={cn('shrink-0 whitespace-nowrap text-right font-semibold tabular-nums text-ink-hi', x.tone)}>{x.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {zero.length > 0 && <p className="text-xs text-ink-low">{t('playerSheet.atZero', { list: zero.map((x) => x.label).join(', ') })}</p>}
      {none.length > 0 && <p className="text-xs text-ink-low">{t('playerSheet.noData', { list: none.map((x) => x.label).join(', ') })}</p>}
    </>
  )
}

/** Why a block is empty and what to do about it (never a silent empty block). */
export function WhyEmpty({ text, action, onAction, busy }: { text: string; action?: string; onAction?: () => void; busy?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-hextech-text-dim">
      <span>{text}</span>
      {action && onAction && (
        <Button size="sm" variant="outline" disabled={busy} onClick={onAction}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{action}
        </Button>
      )}
    </div>
  )
}

export interface IndivCtx {
  sheet: PlayerStatsSheet
  role: string
  indiv: PlayerSessionStats | null
  state: IndivState
  onExtract?: () => void
  extracting?: boolean
  /** Team sessions: team game id → Riot match id, to find a game's recording in the local library (solo ids are local already). */
  gameMatchIds?: Record<string, string>
}

/** What the timeline-based blocks read: the picked game, or the session's totals. */
export function useIndivView({ sheet, indiv }: Pick<IndivCtx, 'sheet' | 'indiv'>) {
  const single = sheet.gameIndex != null
  const g: PlayerGameStats | null = single ? indiv?.games.find((x) => x.gameIndex === sheet.gameIndex) ?? null : null
  const tot = indiv?.total ?? null
  const hasTimeline = single ? g?.timelineStatus === 'ready' : (tot?.gamesWithTimeline ?? 0) > 0
  return { single, g, tot, hasTimeline }
}

/** Shared empty-reason for every timeline block. */
export function useReason(ctx: IndivCtx) {
  const { t } = useTranslation()
  const { single, g, hasTimeline } = useIndivView(ctx)
  if (ctx.state === 'loading') return { text: t('teamSessions.detail.indiv.loading') }
  if (ctx.state === 'unavailable') return { text: t('teamSessions.detail.indiv.unavailable') }
  if (ctx.state === 'error') return { text: t('teamSessions.detail.indiv.error') }
  if (hasTimeline) return null
  const status = single ? g?.timelineStatus : undefined
  return {
    text: ctx.sheet.source === 'solo'
      ? t(status === 'no-players' ? 'playerSheet.soloNoPlayers' : 'playerSheet.soloNoTimeline')
      : t(single && !g ? 'teamSessions.detail.indiv.noPlayer' : status === 'no-timeline' || !single ? 'teamSessions.detail.indiv.noTimelineWhy' : 'teamSessions.detail.indiv.noPlayersWhy'),
    action: ctx.onExtract ? t(ctx.extracting ? 'teamSessions.detail.indiv.enriching' : 'teamSessions.detail.indiv.extract') : undefined,
  }
}

/** The Empreinte against the lane opponent (10 axes in 3 sectors, DECISIONS 03/12): the player sheet's « Chiffres » tab (back on 03/12) and « Bilan des sessions ». */
export function RadarBlock(ctx: IndivCtx & { compact?: boolean }) {
  const { t } = useTranslation()
  const { single, g } = useIndivView(ctx)
  const reason = useReason(ctx)
  const axes = single ? g?.radar ?? [] : ctx.indiv?.radar ?? []
  const opp = g?.vsOpponent
  return (
    <Section title={t('teamSessions.detail.indiv.radarTitle')} right={single && opp ? <span className="font-mono text-[11px] text-hextech-text-dim">{t('teamSessions.detail.indiv.vsName', { name: opp.opponentName })}</span> : undefined}>
      {axes.length >= 3 ? <PlayerRadar axes={axes} compact={ctx.compact} />
        : <WhyEmpty text={reason?.text ?? t('teamSessions.detail.indiv.radarNoOpponent')} action={reason?.action} onAction={ctx.onExtract} busy={ctx.extracting} />}
    </Section>
  )
}

export function IsolationBlock(ctx: IndivCtx & { cols?: 1 | 2 }) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const src = single ? g : tot
  const keys = ['deathsBefore14', 'isolatedDeathsAfter14', 'isolatedKills', 'plates'] as const
  return (
    <Section title={t('teamSessions.detail.indiv.isolation')} detail={!reason && !single ? t('teamSessions.detail.indiv.sumNote', { count: tot?.gamesWithTimeline ?? 0 }) : undefined}>
      {reason
        ? <WhyEmpty text={reason.text} action={reason.action} onAction={ctx.onExtract} busy={ctx.extracting} />
        : <KeyValues cols={ctx.cols ?? 2} items={keys.map((k) => ({ key: k, label: t(`teamSessions.detail.indiv.${k}`), value: src?.[k] == null ? null : num(src[k]) }))} />}
    </Section>
  )
}

export function VsOpponentBlock(ctx: IndivCtx) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const opp = g?.vsOpponent ?? null
  const at = (w: 'at10' | 'at15' | 'end', f: 'goldDiff' | 'xpDiff') => (single ? opp?.[w][f] ?? null : tot?.[w][f] ?? null)
  // The end-of-game diffs come from the match itself (no timeline needed): shown whenever they exist.
  return (
    <Section title={t('teamSessions.detail.indiv.vsOpponent')} right={single && opp ? <span className="font-mono text-[11px] text-hextech-text-dim">{opp.opponentName} · <ChampName id={opp.opponentChampion} inline size={14} /></span> : undefined}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-hextech-text">
          <thead className="text-xs uppercase tracking-wider text-hextech-text-dim">
            <tr>
              <th scope="col" className="px-2 py-1.5 text-left font-semibold"><span className="sr-only">{t('playerSheet.metric')}</span></th>
              {(['at10', 'at15', 'atEnd'] as const).map((k) => <th key={k} scope="col" className="px-2 py-1.5 text-right font-semibold">{t(`teamSessions.detail.indiv.${k}`)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-hextech-border-dim/40">
            {(['goldDiff', 'xpDiff'] as const).map((f) => (
              <tr key={f} className="h-9">
                <th scope="row" className="px-2 text-left font-medium">{t(`teamSessions.detail.indiv.${f}`)}</th>
                {(['at10', 'at15', 'end'] as const).map((w) => { const x = at(w, f); return <td key={w} className={cn('px-2 text-right font-mono tabular-nums', tone(x))}>{signed(x)}</td> })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reason ? <WhyEmpty text={reason.text} />
        : !single && <p className="text-[11px] text-hextech-text-dim">{t('teamSessions.detail.indiv.avgNote')}</p>}
    </Section>
  )
}

export function VsTeamBlock(ctx: IndivCtx) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const support = ctx.role === 'SUPPORT'
  const gold = single ? g?.goldVsTeamAvgPct ?? null : tot?.goldVsTeamAvgPct ?? null
  const xp = single ? g?.xpVsTeamAvgPct ?? null : tot?.xpVsTeamAvgPct ?? null
  const show = (v: number | null) => (v == null ? null : signed(v, (n) => nf(n, 1), ' %'))
  return (
    <Section title={t('teamSessions.detail.indiv.vsTeam')}>
      {support
        ? <p className="text-xs text-ink-low">{t('teamSessions.detail.indiv.vsTeamSupport')}</p>
        : gold == null && xp == null && reason
          ? <WhyEmpty text={reason.text} />
          : (
            <>
              <KeyValues cols={2} items={[
                { key: 'gold', label: t('teamSessions.detail.indiv.goldVsTeam'), value: show(gold), tone: tone(gold) },
                { key: 'xp', label: t('teamSessions.detail.indiv.xpVsTeam'), value: show(xp), tone: tone(xp) },
              ]} />
              <p className="text-xs text-ink-low">{t('teamSessions.detail.indiv.vsTeamNote')}</p>
            </>
          )}
    </Section>
  )
}
