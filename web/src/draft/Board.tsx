import { useState } from 'react'
import type { DragEvent, KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isOver, canUndo, curGame, lanesOf, lastActionStep, LANES, myTeam, remainingMs, sideOf, slotsOf, swapLanes, undosLeft } from './derive'
import type { Slot, Team } from './derive'
import type { Snapshot } from './client'
import { initials, ROLE_ICON_GOLD, useNow } from './parts'
import { RosterRows, teamARoster } from './Roster'
import type { RosterLine } from './Roster'
import type { Assets } from './parts'
import { HelpZone } from './HelpBubbles'

export interface ColumnProps {
  team: Team
  snap: Snapshot
  assets: Assets
  /** the step of a validation to celebrate (heartbeat), or null */
  beat: { step: number; at: number } | null
  /** lanes the person has just moved, waiting for the server's snapshot */
  lanesOverride: string[] | null
  onLanes: (order: string[]) => void
  /** the opponent's players, holder's browser only (null for everybody else) */
  opponent?: RosterLine[] | null
  clockOffset: number
  send: (m: import('./client').ClientMessage) => boolean
}

const teamName = (s: Snapshot, t: Team) => (t === 'A' ? s.options.teamAName : s.options.teamBName)
export { teamName }

/** The time left of the active slot: a bar that is consumed, and the figures (none without a timer). */
function useActiveClock(snap: Snapshot, offset: number): { text: string | null; pct: number | null } {
  const live = snap.phase === 'draft' && snap.deadline !== null && !snap.paused
  const now = useNow(live)
  if (snap.phase !== 'draft' || snap.options.timerSec === null) return { text: null, pct: null }
  const ms = remainingMs(snap, now, offset)
  if (ms === null) return { text: null, pct: null }
  const t = Math.ceil(ms / 1000)
  return { text: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, pct: Math.max(0, Math.min(100, (ms / (snap.options.timerSec * 1000)) * 100)) }
}

/** The small « Annuler » sits on the slot of the team's last validated action, while it can still be cancelled. */
function UndoMini({ snap, team, step, send, className }: { snap: Snapshot; team: Team; step: number; send: ColumnProps['send']; className: string }) {
  const { t } = useTranslation()
  if (myTeam(snap) !== team || !canUndo(snap) || lastActionStep(curGame(snap)) !== step) return null
  const label = `${t('draftRoom.foot.undo')} (${undosLeft(snap, team)}/3)`
  return <button type="button" className={className} onClick={(e) => { e.stopPropagation(); send({ type: 'undo' }) }} aria-label={label} title={label}>{className.includes('ban') ? '↶' : t('draftRoom.foot.undoShort')}</button>
}

function BanCell({ slot, team, snap, assets, beat, pct, send }: { slot: Slot; team: Team; snap: Snapshot; assets: Assets; beat: ColumnProps['beat']; pct: number | null; send: ColumnProps['send'] }) {
  const { t } = useTranslation()
  const beating = beat && beat.step === slot.step
  const c = `var(--${sideOf(snap, team) === 'blue' ? 'blue' : 'red'})`
  const cls = ['ban']
  let content: React.ReactNode = `${slot.rank}`
  let label = t('draftRoom.col.banN', { n: slot.rank })
  if (slot.state === 'done') {
    cls.push('on')
    if (slot.champion) {
      content = <img src={assets.icon(slot.champion)} alt="" />
      label = `${label}: ${assets.name(slot.champion)}`
    } else {
      content = '—'
      label = `${label}: ${t('draftRoom.col.noBan')}`
    }
  } else if (slot.state === 'skip') {
    cls.push('skip')
    content = <span className="pen">{t('draftRoom.col.penaltyShort')}</span>
    label = `${label}: ${t('draftRoom.col.penalty')}`
  } else if (slot.state === 'cur') {
    cls.push(slot.hover ? 'hov' : 'cur', 'act')
    if (slot.hover) content = <img src={assets.icon(slot.hover)} alt="" />
    label = `${label}: ${t('draftRoom.col.current')}`
  } else cls.push('wait')
  if (beating) cls.push('beat')
  return (
    <div className="banw">
      <div className={cls.join(' ')} style={{ ['--c' as string]: c }} role="img" aria-label={label} key={beating ? beat!.at : 'n'}>
        {content}
        {slot.state === 'cur' && pct !== null && <div className="actbar"><i style={{ width: `${pct}%` }} /></div>}
      </div>
      <UndoMini snap={snap} team={team} step={slot.step} send={send} className="undo ban" />
    </div>
  )
}

function PickCard({ slot, team, snap, assets, beat, clock, send }: { slot: Slot; team: Team; snap: Snapshot; assets: Assets; beat: ColumnProps['beat']; clock: { text: string | null; pct: number | null }; send: ColumnProps['send'] }) {
  const { t } = useTranslation()
  const c = `var(--${sideOf(snap, team) === 'blue' ? 'blue' : 'red'})`
  const beating = !!beat && beat.step === slot.step
  const champ = slot.champion ?? slot.hover
  const pickLabel = `${sideOf(snap, team) === 'blue' ? 'B' : 'R'}${slot.rank}`
  const cls = ['pick']
  if (slot.state === 'wait') cls.push('empty')
  if (slot.state === 'cur') cls.push('cur', 'act')
  if (beating) cls.push('beat')
  const showArt = champ && (slot.state === 'done' || slot.state === 'cur')
  return (
    <div className={cls.join(' ')} style={{ ['--c' as string]: c }} role="group" aria-label={`${pickLabel}${champ ? `: ${assets.name(champ)}` : ''}`}>
      {showArt && (
        <>
          <div className={`art${slot.state === 'cur' ? ' hov' : ''}`} style={{ backgroundImage: `url(${assets.art(champ!)})` }} key={`a${beating ? beat!.at : 0}`} />
          <div className="shade" />
        </>
      )}
      <div className="pn">{pickLabel}</div>
      {showArt ? <div className="cn">{assets.name(champ)}</div> : null}
      {slot.state === 'cur' && champ && <div className="pl">{t('draftRoom.col.hoverNote')}</div>}
      {slot.state === 'cur' && !champ && <div className="pl" style={{ color: 'var(--accent)' }}>{t('draftRoom.col.choosing')}</div>}
      {slot.state === 'wait' && (
        <>
          <div className="big">{slot.rank}</div>
          <div className="wait">{t('draftRoom.col.waiting')}</div>
        </>
      )}
      {slot.state === 'cur' && <div className={`tag ${champ ? 'hov' : 'turn'}`}>{champ ? t('draftRoom.col.hoverTag') : t('draftRoom.col.turnTag')}</div>}
      {slot.state === 'cur' && clock.text && <div className="actclock mono">{clock.text}</div>}
      {slot.state === 'cur' && clock.pct !== null && <div className="actbar"><i style={{ width: `${clock.pct}%` }} /></div>}
      <UndoMini snap={snap} team={team} step={slot.step} send={send} className="undo" />
      {beating && <div className="tag ok" key={`t${beat!.at}`}>{t('draftRoom.col.lockedTag')}</div>}
      {slot.state === 'done' && slot.auto && !beating && <div className="tag auto">{t('draftRoom.col.autoTag')}</div>}
    </div>
  )
}

/** The lane cards that replace the pick panel after the draft: drag and drop, click then click, or Alt + arrows. */
function LaneCards({ team, snap, assets, lanesOverride, onLanes }: Pick<ColumnProps, 'team' | 'snap' | 'assets' | 'lanesOverride' | 'onLanes'>) {
  const { t } = useTranslation()
  const g = curGame(snap)
  const c = `var(--${sideOf(snap, team) === 'blue' ? 'blue' : 'red'})`
  const mine = myTeam(snap) === team
  const editable = mine && snap.phase === 'lanes' && !g.lanesDone[team]
  const order = lanesOverride ?? lanesOf(snap, team)
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [picked, setPicked] = useState<number | null>(null)

  const move = (a: number, b: number) => {
    if (!editable || a === b) return
    const cur = order.filter((x): x is string => !!x)
    if (cur.length !== 5) return
    onLanes(swapLanes(cur, a, b))
  }
  const onKey = (e: KeyboardEvent, i: number) => {
    if (!editable) return
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const to = i + (e.key === 'ArrowUp' ? -1 : 1)
      if (to >= 0 && to < 5) move(i, to)
      return
    }
    if (e.key === 'Escape') setPicked(null)
  }
  const onClick = (i: number) => {
    if (!editable) return
    if (picked === null) setPicked(i)
    else {
      move(picked, i)
      setPicked(null)
    }
  }
  const onDrop = (e: DragEvent, i: number) => {
    e.preventDefault()
    const a = Number(e.dataTransfer.getData('text/plain'))
    setFrom(null)
    setOver(null)
    if (Number.isInteger(a)) move(a, i)
  }

  return (
    <div className="picks">
      {LANES.map((lane, i) => {
        const champ = order[i]
        const cls = ['pick', 'lane']
        const isDrag = from === i || picked === i
        const isDrop = over === i && from !== null && from !== i
        if (isDrag) cls.push('drag')
        if (isDrop) cls.push('drop')
        if (!editable) cls.push('locked')
        const exchange = isDrop && order[from!] ? t('draftRoom.lanes.swapWith', { name: assets.name(order[from!]) }) : null
        return (
          <button
            key={lane}
            type="button"
            className={cls.join(' ')}
            style={{ ['--c' as string]: c }}
            draggable={editable}
            disabled={!editable}
            aria-pressed={editable ? picked === i : undefined}
            aria-keyshortcuts={editable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            aria-label={`${t(`draftRoom.lane.${lane}`)}: ${champ ? assets.name(champ) : '—'}`}
            onClick={() => onClick(i)}
            onKeyDown={(e) => onKey(e, i)}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', String(i))
              e.dataTransfer.effectAllowed = 'move'
              setFrom(i)
            }}
            onDragEnd={() => { setFrom(null); setOver(null) }}
            onDragOver={(e) => { if (editable) { e.preventDefault(); setOver(i) } }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => onDrop(e, i)}
          >
            {champ && <div className="art" style={{ backgroundImage: `url(${assets.art(champ)})` }} />}
            <div className="shade" />
            <div className="ln">
              <img src={ROLE_ICON_GOLD[lane]} alt="" />
              <span>{t(`draftRoom.laneShort.${lane}`)}</span>
            </div>
            <div className="pn">{`${sideOf(snap, team) === 'blue' ? 'B' : 'R'}${i + 1}`}</div>
            {champ && <div className="cn">{assets.name(champ)}</div>}
            {editable && <div className="grip" aria-hidden>≡</div>}
            {isDrag && <div className="dtag">{t('draftRoom.lanes.moving')}</div>}
            {isDrop && exchange && <div className="dtag">{exchange}</div>}
          </button>
        )
      })}
    </div>
  )
}

export function TeamColumn(props: ColumnProps) {
  const { team, snap, assets, beat } = props
  const { t } = useTranslation()
  const clock = useActiveClock(snap, props.clockOffset)
  const side = sideOf(snap, team)
  const c = `var(--${side === 'blue' ? 'blue' : 'red'})`
  const { bans, picks } = slotsOf(snap, team)
  const g = curGame(snap)
  const lanePhase = snap.phase === 'lanes' || snap.phase === 'playing' || isOver(snap)
  const placed = lanePhase && g.lanes[team]
  const name = teamName(snap, team)
  const beforeDraft = snap.phase === 'side' || snap.phase === 'ready'
  const ctxA = snap.context?.teamA ?? []
  const rosterLines: RosterLine[] | null = !beforeDraft ? null
    : team === 'A' ? (ctxA.length > 0 ? teamARoster(ctxA, t('draftRoom.roster.starter'), t('draftRoom.roster.sub')) : null)
      : (props.opponent && props.opponent.length > 0 ? props.opponent : null)
  const ready = snap.phase === 'ready' && snap.ready[team]
  let right: React.ReactNode
  if (snap.phase === 'lanes') {
    right = g.lanesDone[team] ? (
      <div className="wins ok"><b aria-hidden>✓</b><span>{t('draftRoom.col.lanesOk')}</span></div>
    ) : (
      <div className="wins"><b aria-hidden>…</b><span>{t('draftRoom.col.placing')}</span></div>
    )
  } else if (ready) {
    right = <div className="wins ok"><b aria-hidden>✓</b><span>{t('draftRoom.col.ready')}</span></div>
  } else {
    right = <div className="wins"><b>{snap.score[team]}</b><span>{t('draftRoom.col.series')}</span></div>
  }
  return (
    <section className="col" style={{ ['--c' as string]: c }} aria-label={name}>
      <div className="thead">
        <div className="logo" aria-hidden>{initials(name)}</div>
        <div className="tn">
          <div className="nm" title={name}>{name}</div>
          <div className="sd">{side === 'blue' ? t('draftRoom.col.blueTeam') : t('draftRoom.col.redTeam')}</div>
        </div>
        {right}
      </div>
      <div className="bans">
        {bans.some((s) => s.state === 'cur') && clock.text ? <div className="lb clk mono">{clock.text}</div> : <div className="lb">{t('draftRoom.col.bans')}</div>}
        {bans.map((s) => <BanCell key={s.step} slot={s} team={team} snap={snap} assets={assets} beat={beat} pct={clock.pct} send={props.send} />)}
      </div>
      {rosterLines ? (
        <RosterRows lines={rosterLines} color={c} opgg={t('draftRoom.roster.opgg')} />
      ) : placed ? (
        <LaneCards team={team} snap={snap} assets={assets} lanesOverride={props.lanesOverride} onLanes={props.onLanes} />
      ) : (
        <div className="picks">
          {picks.map((s) => <PickCard key={s.step} slot={s} team={team} snap={snap} assets={assets} beat={beat} clock={clock} send={props.send} />)}
          <HelpZone team={team} assets={assets} />
        </div>
      )}
    </section>
  )
}
