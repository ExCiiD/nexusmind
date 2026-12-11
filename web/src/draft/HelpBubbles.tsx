// The help bubbles of the room (Drafter lot 8, spec 6.3, 6.5 and 6.8), for the holder of team A only.
//
// Where they live: in the free margin of a column, i.e. over the EMPTY pick cards that are still waiting under the current
// step. Never over the grid, the timer or the card of the step in progress. When the margin is too small (small window, end
// of the draft) a bubble folds into a small pill on the edge of the column; a click unfolds it over the largest part of the
// column that does not contain the current card. The replies bubble sits in the opponent's column, with a point towards the
// picks that triggered it; every other bubble sits in ours. A bubble never takes the focus and never blocks a click.
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import './helpBubbles.css'
import type { Bubble, BubbleTone, CompBubbleComp, CompLaneView, Mention } from './draftHelpCore'
import { useHelpCtx } from './useHelp'
import type { HelpApi } from './useHelp'
import { ROLE_ICON_GOLD, usePrefersReducedMotion } from './parts'
import type { Assets } from './parts'
import type { Team } from './derive'

const MIN_BUBBLE = 92
const GAP = 6
const COUNTER_H = 28

/** The replies bubble lives next to the opponent's portraits; the others in the margin of our column. */
export const columnOf = (b: Bubble): Team => (b.id.startsWith('replies:') ? 'B' : 'A')

interface Zone { top: number; height: number; anchorTop: number; anchorH: number; runTop: number; runH: number; ends: string }

/**
 * Audit beta.3 (rule: a bubble or a pill never covers anything, and nothing covers it): the stack of bubbles hides the
 * empty cards it sits on WHOLE, never half of one. Its height is the bottom of the first trailing card that holds it all;
 * the cards below stay visible. Pure.
 */
export function coverHeight(ends: readonly number[], content: number, margin: number): number {
  const end = ends.find((e) => e >= content - 0.5)
  return end === undefined ? margin : Math.min(end, margin)
}

/** Measures the free margin of a `.picks` column: the trailing empty cards, the card to anchor a pill on, the largest run without the current card. */
function measure(box: HTMLElement): Zone {
  const slots = [...box.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains('pick'))
  let k = slots.length
  while (k > 0 && slots[k - 1].classList.contains('empty')) k--
  const trailing = slots.slice(k)
  const top = trailing.length > 0 ? trailing[0].offsetTop : box.clientHeight
  const anchor = slots.find((s) => !s.classList.contains('cur')) ?? slots[0]
  let run = { top: 0, h: 0 }
  let start: HTMLElement | null = null
  let last: HTMLElement | null = null
  const close = () => {
    if (start && last) {
      const h = last.offsetTop + last.offsetHeight - start.offsetTop
      if (h > run.h) run = { top: start.offsetTop, h }
    }
    start = last = null
  }
  for (const s of slots) {
    if (s.classList.contains('cur')) close()
    else { start ??= s; last = s }
  }
  close()
  // The bottom of each trailing empty card, from the margin's top: the stack covers whole cards only (audit beta.3).
  const ends = trailing.map((s) => s.offsetTop + s.offsetHeight - top).join(',')
  return { top, height: Math.max(0, box.clientHeight - top), anchorTop: anchor?.offsetTop ?? 0, anchorH: anchor?.offsetHeight ?? 0, runTop: run.top, runH: run.h, ends }
}

export function HelpZone({ team, assets }: { team: Team; assets: Assets }) {
  const api = useHelpCtx()
  const anchor = useRef<HTMLSpanElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const [zone, setZone] = useState<Zone | null>(null)
  const [nat, setNat] = useState<number[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const mine = (api?.result.shown ?? []).filter((b) => columnOf(b) === team)
  const counter = team === 'A' && (api?.result.pending ?? 0) > 0
  const sig = mine.map((b) => b.id).join('|')
  const result = api?.result

  useLayoutEffect(() => {
    const box = anchor.current?.parentElement
    if (!box || !api) return
    const run = () => {
      setZone((z) => {
        const n = measure(box)
        return z && z.top === n.top && z.height === n.height && z.anchorTop === n.anchorTop && z.anchorH === n.anchorH && z.runTop === n.runTop && z.runH === n.runH && z.ends === n.ends ? z : n
      })
      // the natural height of each bubble (an invisible copy), to decide how many fit in the margin
      const hs = ghost.current ? [...ghost.current.children].map((e) => (e as HTMLElement).offsetHeight) : []
      setNat((p) => (p.length === hs.length && p.every((v, i) => v === hs[i]) ? p : hs))
    }
    run()
    const ro = new ResizeObserver(run)
    ro.observe(box)
    // the cards change class (empty → current → done) without changing the size of the column
    const mo = new MutationObserver(run)
    mo.observe(box, { subtree: true, attributes: true, attributeFilter: ['class'], childList: true })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [api, sig, counter, result])

  if (!api || (mine.length === 0 && !counter)) return <span ref={anchor} hidden />

  // Greedy, in order of priority: the first bubble always gets the margin if it holds at least the minimum (it scrolls if it
  // is taller); the next ones only if they fit whole; the others fold into pills.
  const reserve = counter ? COUNTER_H + GAP : 0
  const ready = !!zone && nat.length === mine.length
  const expanded: number[] = []
  let used = 0
  if (ready && zone.height >= MIN_BUBBLE + reserve) {
    mine.forEach((_, i) => {
      const h = Math.max(MIN_BUBBLE, nat[i])
      if (i === 0) { expanded.push(0); used = Math.min(h, zone.height - reserve) }
      else if (expanded.length === i && used + GAP + h <= zone.height - reserve) { expanded.push(i); used += GAP + h }
    })
  }
  const cover = zone ? coverHeight(zone.ends ? zone.ends.split(',').map(Number) : [], used + reserve, zone.height) : 0
  const folded = mine.filter((_, i) => !expanded.includes(i))
  const pillCounter = counter && expanded.length === 0
  const openBubble = folded.find((b) => b.id === open) ?? null

  return (
    <>
      <span ref={anchor} hidden />
      <div className="hz ghost" ref={(e) => e?.setAttribute('inert', '')} aria-hidden>
        <div ref={ghost} className="hz-in">
          {mine.map((b) => <BubbleView key={b.id} b={b} assets={assets} api={api} point={team === 'B'} />)}
        </div>
      </div>
      {zone && expanded.length > 0 && (
        <div className="hz stack" style={{ top: zone.top, height: cover }}>
          {expanded.map((i) => <BubbleView key={mine[i].id} b={mine[i]} assets={assets} api={api} point={team === 'B'} maxH={i === 0 ? Math.min(Math.max(MIN_BUBBLE, nat[0]), cover - reserve) : nat[i]} />)}
          {counter && <Counter api={api} />}
        </div>
      )}
      {zone && (folded.length > 0 || pillCounter) && (
        <>
          <div className="hz pills" style={{ top: zone.anchorTop, height: zone.anchorH }}>
            {folded.map((b) => <Pill key={b.id} b={b} assets={assets} on={open === b.id} onClick={() => setOpen(open === b.id ? null : b.id)} />)}
            {pillCounter && <Counter api={api} pill />}
          </div>
          {openBubble && (
            <div className="hz unfold" style={{ top: zone.runTop, height: zone.runH }}>
              <BubbleView b={openBubble} assets={assets} api={api} point={team === 'B'} onFold={() => setOpen(null)} />
            </div>
          )}
        </>
      )}
    </>
  )
}

function Counter({ api, pill }: { api: HelpApi; pill?: boolean }) {
  const { t } = useTranslation()
  const n = api.result.pending
  return (
    <button type="button" className={`hb-more${pill ? ' pill' : ''}`} onClick={api.rotate} title={t('draftRoom.help.moreTitle')} aria-label={t('draftRoom.help.more', { n })}>
      {t('draftRoom.help.more', { n })}
    </button>
  )
}

const TONE_GLYPH: Record<BubbleTone, string> = { comp: 'C', plan: 'P', threat: '!', answer: 'R', synergy: '+' }

function titleOf(b: Bubble, t: (k: string, o?: Record<string, unknown>) => string, assets: Assets): string {
  if (b.id === 'bans') return t('draftRoom.help.bans')
  if (b.id === 'threats') return t('draftRoom.help.threats')
  if (b.id === 'comps') return b.comps.length === 1 ? t('draftRoom.help.compOne', { name: b.comps[0].name }) : t('draftRoom.help.compMany')
  if (b.id.startsWith('plan:')) {
    const name = (b as Extract<Bubble, { tone: 'plan' }>).name
    // the default names are « Plan A », « Plan B »: no « Plan Plan A »
    return /^plan\b/i.test(name.trim()) ? name : t('draftRoom.help.plan', { name })
  }
  if (b.id.startsWith('replies:')) return t('draftRoom.help.repliesTo', { name: assets.name((b as Extract<Bubble, { tone: 'answer' }>).subject) })
  return t('draftRoom.help.goesWith', { name: assets.name((b as Extract<Bubble, { tone: 'synergy' }>).subject) })
}

function Pill({ b, on, onClick, assets }: { b: Bubble; on: boolean; onClick: () => void; assets: Assets }) {
  const { t } = useTranslation()
  const label = titleOf(b, t, assets)
  return (
    <button type="button" className={`hb-pill tone-${b.tone}`} aria-expanded={on} onClick={onClick} title={label} aria-label={label}>
      <i aria-hidden>{TONE_GLYPH[b.tone]}</i>
      <span>{b.champions.length > 0 ? b.champions.length : ''}</span>
    </button>
  )
}

function BubbleView({ b, assets, api, point, onFold, maxH }: { b: Bubble; assets: Assets; api: HelpApi; point: boolean; onFold?: () => void; maxH?: number }) {
  const { t } = useTranslation()
  const reduced = usePrefersReducedMotion()
  const title = titleOf(b, t, assets)
  return (
    <div className={`hb tone-${b.tone}${point ? ' point' : ''}${reduced ? ' still' : ''}`} role="group" aria-label={title} style={maxH ? { maxHeight: maxH } : undefined}>
      <header>
        <i className="hb-ic" aria-hidden>{TONE_GLYPH[b.tone]}</i>
        <b>{title}</b>
        {onFold && <button type="button" className="hb-x fold" onClick={onFold} aria-label={t('draftRoom.help.fold')} title={t('draftRoom.help.fold')}>▴</button>}
        <button type="button" className="hb-x" onClick={() => api.dismiss(b.id)} aria-label={t('draftRoom.help.dismiss')} title={t('draftRoom.help.dismiss')}>×</button>
      </header>
      <div className="hb-body">
        {b.id === 'bans' && <Chips champions={b.numbered} api={api} assets={assets} numbered />}
        {b.id === 'threats' && <Chips champions={b.champions} api={api} assets={assets} />}
        {b.id.startsWith('replies:') && <Replies b={b as Extract<Bubble, { tone: 'answer' }>} api={api} assets={assets} />}
        {b.id.startsWith('syn:') && <Chips champions={b.champions} api={api} assets={assets} />}
        {b.id.startsWith('plan:') && <PlanRows b={b as Extract<Bubble, { tone: 'plan' }>} api={api} assets={assets} />}
        {b.id === 'comps' && <Comps b={b} api={api} assets={assets} />}
      </div>
    </div>
  )
}

function Chip({ champion, api, assets, mention, taken, rank }: { champion: string; api: HelpApi; assets: Assets; mention?: Mention; taken?: boolean; rank?: number }) {
  const { t } = useTranslation()
  const name = assets.name(champion)
  const note = mention ? (mention.kind === 'with' ? t('draftRoom.help.with', { name: assets.name(mention.partner) }) : mention.partners.length > 0 ? t('draftRoom.help.if', { name: mention.partners.map((p) => assets.name(p)).join(' / ') }) : t('draftRoom.help.ifFree')) : null
  const aria = `${name}${taken ? ` (${t('draftRoom.help.taken')})` : ''}${note ? `, ${note}` : ''}`
  return (
    <button type="button" className={`hb-c${taken ? ' taken' : ''}`} aria-disabled={!api.canHover || taken} onClick={() => { if (!taken) api.hover(champion) }} title={api.canHover && !taken ? `${aria} · ${t('draftRoom.help.click')}` : aria} aria-label={aria}>
      <span className="ic">
        <img src={assets.icon(champion)} alt="" loading="lazy" />
        {rank !== undefined && <em>{rank}</em>}
      </span>
      <span className="nm">{name}</span>
      {taken && <span className="mn">{t('draftRoom.help.taken')}</span>}
      {note && <span className="mn">{note}</span>}
    </button>
  )
}

function Chips({ champions, api, assets, numbered }: { champions: string[]; api: HelpApi; assets: Assets; numbered?: boolean }) {
  return <div className="hb-row">{champions.map((c, i) => <Chip key={c} champion={c} api={api} assets={assets} rank={numbered ? i + 1 : undefined} />)}</div>
}

function Replies({ b, api, assets }: { b: Extract<Bubble, { tone: 'answer' }>; api: HelpApi; assets: Assets }) {
  return <div className="hb-row">{b.items.map((it) => <Chip key={it.champion} champion={it.champion} api={api} assets={assets} taken={it.taken} />)}</div>
}

function PlanRows({ b, api, assets }: { b: Extract<Bubble, { tone: 'plan' }>; api: HelpApi; assets: Assets }) {
  const { t } = useTranslation()
  return (
    <ul className="hb-plan">
      {b.items.map((it) => (
        <li key={`${it.kind}${it.label}${it.champion}`} className={it.current ? 'now' : ''}>
          <button type="button" aria-disabled={!api.canHover} onClick={() => api.hover(it.champion)} title={`${assets.name(it.champion)} · ${t('draftRoom.help.click')}`} aria-label={`${it.label ? (it.kind === 'pick' ? it.label : t('draftRoom.help.banN', { n: it.label })) : t(it.kind === 'ban' ? 'draftRoom.help.banShort' : 'draftRoom.help.pickShort')}: ${assets.name(it.champion)}`}>
            {it.label ? <span className="lb">{it.kind === 'pick' ? it.label : t('draftRoom.help.banN', { n: it.label })}</span> : it.lane && ROLE_ICON_GOLD[it.lane] ? <img className="ln" src={ROLE_ICON_GOLD[it.lane]} alt={t(`draftRoom.lane.${it.lane}`)} /> : it.kind === 'ban' ? <span className="lb">{t('draftRoom.help.banShort')}</span> : null}
            <img src={assets.icon(it.champion)} alt="" loading="lazy" />
            <b>{assets.name(it.champion)}</b>
            {it.current && <em>{t('draftRoom.help.now')}</em>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Comps({ b, api, assets }: { b: Extract<Bubble, { id: 'comps' }>; api: HelpApi; assets: Assets }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const list = all ? b.comps : b.comps.slice(0, b.shown)
  const more = b.comps.length - b.shown
  return (
    <div className="hb-comps">
      {list.map((c) => <CompBlock key={c.id} c={c} api={api} assets={assets} named={b.comps.length > 1} />)}
      {more > 0 && (
        <button type="button" className="hb-unfold" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('draftRoom.help.fewer') : t('draftRoom.help.moreComps', { n: more })}
        </button>
      )}
    </div>
  )
}

function CompBlock({ c, api, assets, named }: { c: CompBubbleComp; api: HelpApi; assets: Assets; named: boolean }) {
  return (
    <div className="hb-comp">
      {named && <h4>{c.name}</h4>}
      {c.lanes.map((l) => <CompLine key={l.lane} l={l} api={api} assets={assets} />)}
    </div>
  )
}

function CompLine({ l, api, assets }: { l: CompLaneView; api: HelpApi; assets: Assets }) {
  const { t } = useTranslation()
  return (
    <div className={`hb-lane${l.picked ? ' done' : ''}`}>
      <img className="ri" src={ROLE_ICON_GOLD[l.lane]} alt={t(`draftRoom.lane.${l.lane}`)} />
      {l.picked ? (
        <span className="got"><img src={assets.icon(l.picked)} alt="" loading="lazy" /><b>{assets.name(l.picked)}</b><em>{t('draftRoom.help.taken')}</em></span>
      ) : (
        <span className="opts">{l.options.map((o) => <Chip key={o.champion} champion={o.champion} api={api} assets={assets} mention={o.mention ?? undefined} />)}</span>
      )}
    </div>
  )
}

/** « Aide » in the top bar (holder only): hide or show the help (key H), the preparation and the plan in force. */
export function HelpMenu() {
  const api = useHelpCtx()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // no preparation and no composition: nothing to help with, the room stays exactly as it is without the help
  if (!api || !api.hasData) return null
  const { prep, candidates, plan } = api
  return (
    <span className="helpbtn">
      <button type="button" className="btn" aria-expanded={open} aria-haspopup="true" aria-keyshortcuts="H" onClick={() => setOpen(!open)} title={t('draftRoom.help.menuTitle')}>
        {api.hidden ? t('draftRoom.help.menuOff') : t('draftRoom.help.menu')} ▾
      </button>
      {open && (
        <div className="helpmenu" role="group" aria-label={t('draftRoom.help.menuTitle')}>
          <button type="button" className="btn" aria-pressed={api.hidden} onClick={api.toggleHidden}>{api.hidden ? t('draftRoom.help.show') : t('draftRoom.help.hide')} · H</button>
          {candidates.length > 0 && (
            <label>
              {t('draftRoom.help.prepLabel')}
              <select value={prep?.id ?? ''} onChange={(e) => api.choosePrep(e.target.value)}>
                {candidates.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          {prep && prep.scenarios.length > 0 && (
            <label>
              {t('draftRoom.help.planLabel')}
              <select value={plan?.id ?? ''} onChange={(e) => api.choosePlan(e.target.value)}>
                {!plan && <option value="">{t('draftRoom.help.noPlan')}</option>}
                {prep.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          {candidates.length === 0 && <p className="hint">{t('draftRoom.help.noPrep')}</p>}
          <p className="hint">{t('draftRoom.help.local')}</p>
        </div>
      )}
    </span>
  )
}
