/**
 * Stats collectives, decision 02/12 (contract docs/contracts/lot13-stats-collectives.md § 6): the averages of every team
 * session sheet in the period and source — the figures the page did not show yet. Counters arrive as totals: divided
 * here by the games counted (or the games with a timeline for a timeline figure); the diffs and `…Pct` are already
 * means. A figure without data reads « — » (team) or says why (player), never 0. The rules block reuses the session
 * sheet's (CollectiveRules).
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionSheets } from '@/lib/collectiveStatsCore'
import { perGameOf, pctOf } from '@/lib/collectiveStatsView'
import { RulesSection } from '@/components/TeamSession/CollectiveRules'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { laneOf } from '@/lib/roleOrder'

const dash = '—'
const num = (v: number | null, d = 1) => (v == null ? dash : nf(v, d))
const pct = (v: number | null) => (v == null ? dash : `${Math.round(v)} %`)
const signed = (v: number | null) => (v == null ? dash : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${nf(Math.abs(Math.round(v)))}`)
const tone = (v: number | null) => (v == null || Math.round(v) === 0 ? 'text-ink' : v > 0 ? 'text-win' : 'text-grave')

function Block({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-md border border-rule p-3">
      <p className="text-xs font-semibold text-ink-hi">{title}</p>
      {note && <p className="text-[10px] text-ink-low">{note}</p>}
      <dl className="mt-2 space-y-1 text-xs">{children}</dl>
    </div>
  )
}
function Line({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-low">{label}</dt>
      <dd className={cn('tabular-nums text-ink-hi', className)}>{value}</dd>
    </div>
  )
}

/** The team's sheets, averaged. */
export function SessionSheetsTeam({ sheets, bare }: { sheets: SessionSheets; /** Inside the lower panel: no frame, no title (the tab says it). */ bare?: boolean }) {
  const { t } = useTranslation()
  const c = sheets.team
  if (!c || c.gamesCounted === 0) return null
  const g = c.gamesCounted
  const tl = c.gamesWithTimeline
  const o = c.objectives
  const pair = (p: { ours: number; theirs: number } | null | undefined) => (p ? `${num(perGameOf(p.ours, g))} – ${num(perGameOf(p.theirs, g))}` : dash)
  const wl = (w: { games: number; wins: number }) => (w.games ? `${w.wins} V · ${w.games - w.wins} D (${pct(pctOf(w.wins, w.games))})` : dash)
  const d = c.deaths
  return (
    <section className={cn('space-y-3', !bare && 'rounded-lg border border-rule bg-surface p-4')} data-session-sheets>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {!bare && <h3 className="font-display text-lg font-bold text-ink-hi">{t('team.collective.sheets.title')}</h3>}
        <p className="text-xs text-ink-low">{t('team.collective.sheets.hint')}</p>
        <span className="text-xs text-ink-low">{t('team.collective.sheets.meta', { sessions: sheets.sessions, games: g, timeline: tl })}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <Block title={t('team.collective.sheets.objectives')} note={t('team.collective.sheets.usThem')}>
          <Line label={t('team.collective.sheets.obj.dragons')} value={pair(o.dragons)} />
          <Line label={t('team.collective.sheets.obj.elder')} value={pair(o.elder)} />
          <Line label={t('team.collective.sheets.obj.grubs')} value={pair(o.grubs)} />
          <Line label={t('team.collective.sheets.obj.herald')} value={pair(o.herald)} />
          <Line label={t('team.collective.sheets.obj.baron')} value={pair(o.baron)} />
          <Line label={t('team.collective.sheets.obj.towers')} value={pair(o.towers)} />
        </Block>
        <Block title={t('team.collective.sheets.firsts')} note={t('team.collective.sheets.firstsNote')}>
          {(['blood', 'tower', 'dragon', 'herald'] as const).map((k) => (
            <Line key={k} label={t(`team.collective.sheets.first.${k}`)} value={pct(pctOf(o.firsts[k].us, o.firsts[k].games))} />
          ))}
        </Block>
        <Block title={t('team.collective.sheets.gold')} note={t('team.collective.sheets.goldNote')}>
          <Line label="10:00" value={signed(c.goldLead.avgAt10)} className={tone(c.goldLead.avgAt10)} />
          <Line label="15:00" value={signed(c.goldLead.avgAt15)} className={tone(c.goldLead.avgAt15)} />
          <Line label="20:00" value={signed(c.goldLead.avgAt20)} className={tone(c.goldLead.avgAt20)} />
          <Line label={t('team.collective.sheets.ahead15')} value={c.goldLead.gamesJudged ? `${c.goldLead.ahead15} / ${c.goldLead.gamesJudged}` : dash} />
          <Line label={t('team.collective.sheets.lostAhead')} value={c.goldLead.gamesJudged ? String(c.goldLead.lostWhileAhead) : dash} className={c.goldLead.lostWhileAhead > 0 ? 'text-grave' : undefined} />
        </Block>
        <Block title={t('team.collective.sheets.fights')}>
          <Line label={t('team.collective.sheets.conversion')} value={c.conversion.fightsWon ? `${pct(c.conversion.ratePct)} (${c.conversion.converted} / ${c.conversion.fightsWon})` : dash} />
          {c.setup?.byKind.map((s) => (
            <Line key={s.kind} label={t('team.collective.sheets.setupOf', { kind: t(`team.collective.sheets.obj.${s.kind === 'dragon' ? 'dragons' : s.kind}`) })}
              value={t('team.collective.sheets.setupValue', { taken: s.taken, lost: s.lost, contested: s.contested })} />
          ))}
          {!c.setup && <Line label={t('team.collective.sheets.setup')} value={dash} />}
        </Block>
        <Block title={t('team.collective.sheets.deaths')} note={t('team.collective.sheets.deathsNote')}>
          {d ? (['early', 'mid', 'late'] as const).map((k) => (
            <Line key={k} label={t(`team.collective.sheets.phase.${k}`)} value={t('team.collective.sheets.deathsValue', { isolated: num(perGameOf(d[k].isolated, tl)), grouped: num(perGameOf(d[k].grouped, tl)) })} />
          )) : <Line label={t('team.collective.sheets.deaths')} value={dash} />}
        </Block>
        <Block title={t('team.collective.sheets.sides')}>
          <Line label={t('teamCollective.sideBlue')} value={wl(c.bySide.blue)} />
          <Line label={t('teamCollective.sideRed')} value={wl(c.bySide.red)} />
          <Line label={t('team.collective.sheets.short')} value={wl(c.byDuration.short)} />
          <Line label={t('team.collective.sheets.medium')} value={wl(c.byDuration.medium)} />
          <Line label={t('team.collective.sheets.long')} value={wl(c.byDuration.long)} />
        </Block>
      </div>
      {c.rules && c.rules.games > 0 && <RulesSection rules={c.rules} noTimeline={[]} games={c.rules.games} />}
    </section>
  )
}

/** A block with nothing to show says why, in one line (02/12: never an empty box nor a row of « — »). */
function Why({ text }: { text: string }) {
  return <p className="text-xs text-ink-low" data-why>{text}</p>
}

const normName = (s: string | null | undefined) => (s ?? '').toLowerCase().trim()

/**
 * One player's sheets, averaged (inside the player detail). The same blocks for every player, in the same order
 * (02/12): timeline counters, against the lane opponent, objectives, extras, rules. A block that does not apply is the
 * role's own version (the jungle has no plates: its objective participation stands there), a block without data says
 * why in one line.
 *
 * The sheet's player is tied to the table row by verified puuid (collectiveStatsCore.sessionSheets); when that link is
 * missing (`memberId` null: an account without a verified puuid on one side), the row's name finds it.
 */
export function SessionSheetsPlayer({ sheets, memberId, name, role }: { sheets: SessionSheets | null | undefined; memberId: string; name?: string; role?: string }) {
  const { t } = useTranslation()
  const lane = laneOf(role)
  const p = sheets?.players.find((x) => x.memberId === memberId)
    ?? (name ? sheets?.players.find((x) => x.memberId == null && normName(x.displayName) === normName(name)) : undefined)
    ?? null
  const head = (
    <p className="text-xs text-ink-low">{p ? t('team.collective.sheets.playerTitle', { count: p.gamesCounted }) : t('team.collective.sheets.playerTitle', { count: 0 })}</p>
  )
  if (!sheets || !p || p.gamesCounted === 0) {
    return (
      <div className="space-y-2 border-t border-rule pt-3" data-player-sheets>
        {head}
        <Why text={!sheets ? t('team.collective.why.noSheets') : t('team.collective.why.notInSheets', { name: name ?? '' })} />
      </div>
    )
  }
  const s = p.total
  const tl = s.gamesWithTimeline
  const noTimeline = t('team.collective.why.noTimeline')
  const diff = (k: 'at10' | 'at15' | 'end') => (s[k].goldDiff == null && s[k].xpDiff == null ? t('team.collective.why.noValue') : `${signed(s[k].goldDiff)} gold · ${signed(s[k].xpDiff)} XP`)
  const ev = (e: typeof s.deaths) => (e ? t('team.collective.sheets.events', { total: num(perGameOf(e.total, p.gamesCounted)), early: e.early, isolated: e.isolated, judged: e.judged }) : noTimeline)
  const objectives = s.objectives ?? []
  const took = objectives.reduce((n, o) => n + o.ours, 0)
  const joined = objectives.reduce((n, o) => n + o.participated, 0)
  // The jungle has no lane plates: its share of the team's objectives stands in their place.
  const laneLine = lane === 'JUNGLE'
    ? <Line label={t('team.collective.sheets.objectiveShare')} value={took ? `${Math.round((joined / took) * 100)} %` : t('team.collective.why.noValue')} />
    : <Line label={t('team.collective.sheets.plates')} value={num(perGameOf(s.plates, tl))} />
  const vsTitle = lane === 'JUNGLE' ? t('team.collective.sheets.vsJungler') : lane === 'SUPPORT' ? t('team.collective.sheets.vsSupport') : t('team.collective.sheets.vsOpponent')
  const vsTeam = (v: number | null) => (v == null ? (lane === 'SUPPORT' ? t('team.collective.why.notForSupport') : t('team.collective.why.noValue')) : `${signed(v)} %`)
  return (
    <div className="space-y-2 border-t border-rule pt-3" data-player-sheets>
      {head}
      <div className="grid gap-3 sm:grid-cols-2">
        <Block title={t('team.collective.sheets.playerTimeline')} note={tl ? t('team.collective.sheets.perGameTimeline', { count: tl }) : undefined}>
          {tl === 0 ? <Why text={noTimeline} /> : (
            <>
              <Line label={t('team.collective.sheets.deathsBefore14')} value={num(perGameOf(s.deathsBefore14, tl))} />
              <Line label={t('team.collective.sheets.isolatedDeaths')} value={num(perGameOf(s.isolatedDeathsAfter14, tl))} />
              <Line label={t('team.collective.sheets.isolatedKills')} value={num(perGameOf(s.isolatedKills, tl))} />
              {laneLine}
            </>
          )}
        </Block>
        <Block title={vsTitle} note={tl ? t('team.collective.sheets.meanNote') : undefined}>
          {tl === 0 ? <Why text={noTimeline} /> : (
            <>
              <Line label="10:00" value={diff('at10')} />
              <Line label="15:00" value={diff('at15')} />
              <Line label={t('team.collective.sheets.end')} value={diff('end')} />
              <Line label={t('team.collective.sheets.goldVsTeam')} value={vsTeam(s.goldVsTeamAvgPct)} />
              <Line label={t('team.collective.sheets.xpVsTeam')} value={vsTeam(s.xpVsTeamAvgPct)} />
            </>
          )}
        </Block>
        <Block title={t('team.collective.sheets.playerObjectives')} note={objectives.length ? t('team.collective.sheets.participated') : undefined}>
          {objectives.length ? objectives.map((o) => (
            <Line key={o.kind} label={t(`team.collective.sheets.kind.${o.kind}`, { defaultValue: o.kind })} value={`${o.participated} / ${o.ours}`} />
          )) : <Why text={tl === 0 ? noTimeline : t('team.collective.why.noObjectives')} />}
        </Block>
        <Block title={t('team.collective.sheets.extras')}>
          <Line label={t('team.collective.sheets.soloKills')} value={num(perGameOf(s.extras.soloKills, p.gamesCounted))} />
          <Line label={t('team.collective.sheets.firstBlood')} value={s.extras.firstBloodShare == null ? t('team.collective.why.noValue') : pct(s.extras.firstBloodShare * 100)} />
          <Line label={t('team.collective.sheets.timeDead')} value={s.extras.timeDeadPct == null ? t('team.collective.why.noValue') : `${nf(s.extras.timeDeadPct, 1)} %`} />
          <Line label={t('team.collective.sheets.deathsSummary')} value={ev(s.deaths)} />
          <Line label={t('team.collective.sheets.killsSummary')} value={ev(s.kills)} />
        </Block>
      </div>
      {s.objectiveRules && s.objectiveRules.games > 0
        ? <RulesSection rules={s.objectiveRules} noTimeline={[]} games={s.objectiveRules.games} />
        : <Block title={t('prioRules.title')}><Why text={tl === 0 ? noTimeline : t('team.collective.why.noRules')} /></Block>}
    </div>
  )
}
