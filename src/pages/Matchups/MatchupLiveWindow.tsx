import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScrollText } from 'lucide-react'
import { ChampIcon } from '@/components/analyst/shared'
import { cn } from '@/lib/utils'
import type { LiveSheet } from '@/lib/matchupLiveCore'
import { skillPriority, type Edge } from '@/lib/matchupBoardCore'
import { useRuneIndex, RunePageStrip } from './RuneBits'
import { useRuneTree } from './useMatchupData'
import { useItemName } from './TimingRow'
import { SummonerPicksView } from './IconText'
import { ItemsView } from './ItemSlotPicker'
import { VERDICT_VAR } from './verdict'

interface Bridge {
  get: () => Promise<LiveSheet | null>
  choose: (key: string | null) => Promise<LiveSheet | null>
  onState: (cb: (s: LiveSheet) => void) => () => void
}
const bridge = (): Bridge | null => (window as unknown as { matchupLive?: Bridge }).matchupLive ?? null

/**
 * « Fiche matchup » on the second screen (electron/main/matchupLive.ts): the player's own card for the lane matchup,
 * big enough to read at a glance during the game. Its own window, its own three-call bridge (no window.api). When
 * the opponent is uncertain, or wrong, the player picks it among the enemies shown.
 */
export function MatchupLiveWindow() {
  const { t } = useTranslation()
  const styles = useRuneTree()
  const index = useRuneIndex(styles)
  const [s, setS] = useState<LiveSheet | null>(null)
  const itemName = useItemName()

  useEffect(() => {
    const b = bridge()
    if (!b) return
    void b.get().then((x) => { if (x) setS(x) })
    return b.onState(setS)
  }, [])

  const choose = (key: string) => { void bridge()?.choose(s?.chosen && s.opponent === key ? null : key).then((x) => { if (x) setS(x) }) }
  const c = s?.card?.content
  const verdictColor = s?.card?.verdict ? VERDICT_VAR[s.card.verdict] : 'var(--rule-strong)'
  const edge = (label: string, e: Edge | null, note?: string) => e && (
    <span className={cn('rounded px-2 py-0.5 text-xs font-bold uppercase', e === 'me' ? 'bg-win/20 text-win' : e === 'them' ? 'bg-fatale/20 text-fatale' : 'bg-rule text-ink')}>
      {label} · {t(`matchups.edge.${e}`)}{note ? <span className="ml-1 font-normal normal-case">{note}</span> : null}
    </span>
  )
  const block = (label: string, text: string | undefined, tone?: string) => (text?.trim() ? (
    <section className="min-w-0 rounded-lg border border-rule bg-surface/70 p-2.5" style={tone ? { boxShadow: `inset 3px 0 0 ${tone}` } : undefined}>
      <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</h3>
      <p className="mt-0.5 whitespace-pre-line text-[14px] leading-snug text-ink-hi">{text}</p>
    </section>
  ) : null)

  return (
    <div className="flex h-screen flex-col gap-2.5 overflow-hidden bg-ground p-3 text-ink" data-testid="matchup-live">
      <header className="flex shrink-0 items-center gap-2.5 rounded-lg border border-rule bg-surface p-2.5" style={{ boxShadow: `inset 4px 0 0 ${verdictColor}` }}>
        {s?.champion ? <ChampIcon championKey={s.champion} size={40} /> : <ScrollText className="h-8 w-8 text-brand" />}
        <span className="text-xs font-bold text-ink-low">vs</span>
        {s?.opponent ? <ChampIcon championKey={s.opponent} size={48} /> : <span className="h-12 w-12 rounded bg-raised" />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-extrabold uppercase leading-tight text-ink-hi">{s?.opponent ?? t('matchups.live.noOpponent')}</p>
          <p className="text-xs" style={{ color: s?.card?.verdict ? verdictColor : undefined }}>
            {s?.card?.verdict ? t(`matchups.verdicts.${s.card.verdict}`) : s?.lane ? t(`matchups.lanes.${s.lane}`) : t('matchups.live.title')}
          </p>
        </div>
        <span className="shrink-0 rounded border border-rule px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-low">{t(`matchups.live.phase.${s?.phase ?? 'idle'}`)}</span>
      </header>

      {s && s.enemies.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center gap-1.5" role="radiogroup" aria-label={t('matchups.live.pick')}>
          <span className="text-[11px] text-ink-low">{s.opponent ? t('matchups.live.notHim') : t('matchups.live.pick')}</span>
          {s.enemies.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={s.opponent === k} onClick={() => choose(k)} title={k}
              className={cn('rounded-md p-0.5', s.opponent === k ? 'ring-2 ring-brand' : 'opacity-60 hover:opacity-100')}>
              <ChampIcon championKey={k} size={28} />
            </button>
          ))}
        </div>
      )}

      <main className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
        {!s || !s.champion ? (
          <p className="m-auto max-w-[280px] text-center text-sm text-ink-low">{t('matchups.live.waiting')}</p>
        ) : !s.opponent ? (
          <p className="m-auto max-w-[280px] text-center text-sm text-ink-low">{t('matchups.live.pickHint')}</p>
        ) : !c ? (
          <p className="m-auto max-w-[300px] text-center text-sm text-ink-low">{t('matchups.live.noCard', { name: s.opponent })}</p>
        ) : (
          <>
            {c.recap && <p className="rounded-lg bg-brand/10 p-2.5 text-[17px] font-bold leading-snug text-ink-hi" data-testid="live-recap">{c.recap}</p>}
            {(c.earlyPrio || c.lvl6) && (
              <div className="flex flex-wrap gap-1.5">{edge(t('matchups.field.earlyPrio'), c.earlyPrio)}{edge(t('matchups.field.lvl6'), c.lvl6, c.lvl6Note)}</div>
            )}
            {(c.summoners || c.build.start || c.build.core || c.buildItems.start.length || c.buildItems.firstBack.length || c.buildItems.core.length) && (
              <section className="flex flex-col gap-1.5 rounded-lg border border-rule bg-surface/70 p-2.5" data-testid="live-build">
                {c.summoners && <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.summoners')}</span><SummonerPicksView picks={c.summonerPicks} text={c.summoners} size={26} /></div>}
                {(c.buildItems.start.length > 0 || c.build.start) && <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.build_start')}</span><ItemsView ids={c.buildItems.start} text={c.build.start} slot="start" size={26} /></div>}
                {(c.buildItems.firstBack.length > 0 || c.build.firstBack) && <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.build_firstBack')}</span><ItemsView ids={c.buildItems.firstBack} text={c.build.firstBack} slot="firstBack" size={26} /></div>}
                {(c.buildItems.core.length > 0 || c.build.core) && <div className="flex items-center gap-2"><span className="w-20 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.build_core')}</span><ItemsView ids={c.buildItems.core} text={c.build.core} slot="core" size={26} /></div>}
              </section>
            )}
            {c.skillOrder.length > 0 && (
              <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-hi" data-testid="live-skills">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.skill.title')}</span>
                <b>{skillPriority(c.skillOrder).join(' > ')}</b>
                <span className="font-mono text-xs text-ink-low">{c.skillOrder.slice(0, 6).join(' ')}{c.skillOrder.length > 6 ? ' …' : ''}</span>
              </p>
            )}
            {c.timings.length > 0 && (
              <section className="rounded-lg border border-rule bg-surface/70 p-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.tab.timings')}</h3>
                <ul className="mt-1 grid gap-1">
                  {c.timings.map((tm, i) => (
                    <li key={i} className="flex items-baseline gap-2 text-[14px]">
                      <span className={cn('shrink-0 rounded-full border px-2 text-xs font-bold text-ink-hi', tm.who === 'them' ? 'border-fatale bg-fatale/10' : tm.who === 'me' ? 'border-win bg-win/10' : 'border-rule-strong')}>
                        {(tm.itemId != null && itemName(tm.itemId)) || tm.at}{tm.endLevel ? ` → lvl ${tm.endLevel}` : ''}
                      </span>
                      <span className="min-w-0 text-ink-hi">{tm.note}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {c.spells.length > 0 && (
              <section className="rounded-lg border border-rule bg-surface/70 p-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.spells')}</h3>
                <ul className="mt-1 grid gap-1">
                  {c.spells.map((sp, i) => (
                    <li key={i} className="flex items-baseline gap-2 text-[14px]">
                      <span className="inline-block min-w-[22px] rounded bg-ink-hi px-1 text-center text-xs font-extrabold text-ground">{sp.slot}</span>
                      {sp.cd && <b className="text-ink-hi">{sp.cd}</b>}<span className="text-ink">{sp.note}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {block(t('matchups.field.never'), c.never, 'var(--fatale)')}
            {block(t('matchups.field.abuse'), c.abuse, 'var(--win)')}
            {block(t('matchups.field.watch'), c.watch, 'var(--series-gold)')}
            {block(t('matchups.field.trades'), c.trades)}
            {block(t('matchups.field.patterns'), c.patterns)}
            {block(t('matchups.field.general'), c.general)}
            {s.page && (
              <section className="rounded-lg border border-rule bg-surface/70 p-2.5">
                <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.runes')} · {s.page.name}{s.page.baseId && <span className="ml-1.5 rounded bg-series-violet/20 px-1.5 py-0.5 text-[10px] text-ink-hi" data-testid="live-variant">{t('matchups.variant.badge')}</span>}</h3>
                <RunePageStrip page={s.page} index={index} />
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
