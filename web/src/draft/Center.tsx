import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  canUndo, championStatusMap, clockText, curGame, lanesOf, LANES, myTeam, other, penaltyResults, picksOfGame, recapColumns, recapGames, remainingMs,
  SEQUENCE, sideChooser, sideOf, stepInfo, STEP_COUNT, teamOnSide,
} from './derive'
import type { Role } from '@/lib/championRoles'
import type { LaneRecapEntry, Team } from './derive'
import type { ClientMessage, Snapshot } from './client'
import { teamName } from './Board'
import { fold, LANE_LIST, ROLE_ICON, ROLE_ICON_GOLD, useNow } from './parts'
import type { Assets } from './parts'
import { useHelpCtx } from './useHelp'

export interface CenterProps {
  snap: Snapshot
  assets: Assets
  clockOffset: number
  seriesId: string
  send: (m: ClientMessage) => boolean
  lanesOverride: Record<Team, string[] | null>
}

const sideColor = (side: 'blue' | 'red') => `var(--${side})`

// ------------------------------------------------------------------ header with the clock

function TurnHeader({ snap, clockOffset, kind }: { snap: Snapshot; clockOffset: number; kind: 'draft' | 'grace' | 'lanes' | 'other' }) {
  const { t } = useTranslation()
  const live = snap.deadline !== null && !snap.paused
  const now = useNow(live)
  const ms = remainingMs(snap, now, clockOffset)
  const total = kind === 'draft' ? (snap.options.timerSec ?? 0) * 1000 : kind === 'grace' ? 10_000 : kind === 'lanes' ? 30_000 : 0
  const pct = ms !== null && total > 0 ? Math.max(0, Math.min(100, (ms / total) * 100)) : 0
  const mine = myTeam(snap)
  let ph = ''
  let act: React.ReactNode = null
  let color = 'var(--accent)'
  if (kind === 'draft' && snap.turn) {
    const info = stepInfo(snap.step)!
    const name = teamName(snap, snap.turn)
    color = sideColor(sideOf(snap, snap.turn))
    ph = t('draftRoom.turn.header', { kind: t(info.type === 'ban' ? 'draftRoom.turn.kindBan' : 'draftRoom.turn.kindPick'), phase: info.phase, rank: info.rank, game: snap.game })
    act = <><em>{name}</em> {t(info.type === 'ban' ? 'draftRoom.turn.bans' : 'draftRoom.turn.picks')}</>
  } else if (kind === 'grace') {
    ph = t('draftRoom.turn.graceHeader', { game: snap.game, total: snap.totalGames })
    act = t('draftRoom.turn.graceAct')
  } else if (kind === 'lanes') {
    ph = t('draftRoom.turn.lanesHeader', { game: snap.game, total: snap.totalGames })
    act = mine ? <>{t('draftRoom.turn.lanesMine')}</> : t('draftRoom.turn.lanesOthers')
  }
  const stepShown = kind === 'draft' ? Math.min(snap.step + 1, STEP_COUNT) : STEP_COUNT
  const label = snap.paused ? t('draftRoom.turn.paused') : snap.deadline === null ? t('draftRoom.turn.noTimer') : t('draftRoom.turn.timeLeft')
  return (
    <div className="turn" style={{ borderTopColor: color, ['--c' as string]: color }}>
      <div className="who">
        <div className="ph">{ph}</div>
        <div className={`act${kind === 'lanes' || kind === 'grace' ? ' long' : ''}`}>{act}</div>
      </div>
      <div className="tm" role="timer" aria-label={label}>
        <b className={`mono${ms !== null && ms <= 5000 && kind === 'draft' ? ' low' : ''}`}>{clockText(ms)}</b>
        <div className="bar"><i style={{ width: `${pct}%` }} /></div>
        <span>{label}</span>
      </div>
      <div className="stepn">
        <b>{stepShown}/{STEP_COUNT}</b>
        <span>{t('draftRoom.turn.step')}</span>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ banners

function PenaltyBanner({ snap, send, assets }: { snap: Snapshot; send: CenterProps['send']; assets: Assets }) {
  const { t } = useTranslation()
  const f = snap.pendingPenalties[0]
  if (!f) return null
  const last = snap.game >= snap.totalGames
  const who = teamName(snap, f.against)
  const info = stepInfo(f.step)
  const what = f.champion ? assets.name(f.champion) : null
  return (
    <div className="banner" role="alert">
      <div className="pi" aria-hidden>!</div>
      <div className="pt">
        <b>
          {what
            ? t('draftRoom.pen.title', { team: who, champion: what, kind: t(info?.type === 'ban' ? 'draftRoom.pen.kindBan' : 'draftRoom.pen.kindPick'), rank: info?.rank ?? 1 })
            : t('draftRoom.pen.titleEmpty', { team: who })}
          {snap.pendingPenalties.length > 1 ? ` (+${snap.pendingPenalties.length - 1})` : ''}
        </b>
        <span>{last ? t('draftRoom.pen.bodyLast') : t('draftRoom.pen.body')}</span>
      </div>
      <div className="acts">
        <button type="button" className="btn danger" onClick={() => send({ type: 'penaltyAnswer', faitId: f.id, punir: true })}>{t('draftRoom.pen.punish')}</button>
        <button type="button" className="btn" onClick={() => send({ type: 'penaltyAnswer', faitId: f.id, punir: false })}>{t('draftRoom.pen.leave')}</button>
      </div>
    </div>
  )
}

/** The result of the penalties decided in this series, visible to everyone (« Pénalité : B, −1 ban en G3 »). */
function PenaltyNotes({ snap }: { snap: Snapshot }) {
  const { t } = useTranslation()
  const rs = penaltyResults(snap).filter((r) => (r.game ?? snap.game) >= snap.game || r.game === null)
  if (rs.length === 0) return null
  const r = rs[rs.length - 1]
  return (
    <div className="banner info" role="status">
      <div className="pi" aria-hidden>!</div>
      <div className="pt">
        <b>{r.game !== null ? t('draftRoom.pen.result', { team: teamName(snap, r.team), game: r.game }) : t('draftRoom.pen.resultNoted', { team: teamName(snap, r.team) })}</b>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ recap of the unplayable champions

export function RecapBand({ snap, assets, big, all, collapsed, onToggle }: { snap: Snapshot; assets: Assets; big?: boolean; all?: boolean; collapsed?: boolean; onToggle?: () => void }) {
  const { t } = useTranslation()
  const groups = recapColumns(snap, assets.roles, all)
  const nGames = Math.max(0, ...groups.map((g) => g.cols.length))
  if (nGames === 0) return null
  const total = groups.reduce((n, g) => n + g.cols.reduce((m, col) => m + (col.A ? 1 : 0) + (col.B ? 1 : 0), 0), 0)
  const soft = snap.options.fearless === 'souple'
  const cell = (e: LaneRecapEntry | null) =>
    e ? (
      <img src={assets.icon(e.champion)} alt={assets.name(e.champion)} title={`G${e.game} · ${assets.name(e.champion)} · ${teamName(snap, e.team)} · ${e.side === 'blue' ? t('draftRoom.col.blueTeam') : t('draftRoom.col.redTeam')}`} style={{ ['--bc' as string]: sideColor(e.side) }} />
    ) : (
      <span className="nocell" aria-hidden />
    )
  return (
    <div className={`recap lanes${big ? ' big' : ''}${collapsed ? ' mini' : ''}`} style={{ ['--g' as string]: nGames }} role="group" aria-label={t('draftRoom.recap.title')}>
      <span className="rl">{all ? t('draftRoom.recap.played') : soft ? t('draftRoom.recap.titleSoft') : t('draftRoom.recap.title')}</span>
      <div className="lg">
        {groups.map((g) => (
          <div className="lgrp" key={g.lane} role="group" aria-label={t(`draftRoom.lane.${g.lane}`)}>
            <img className="li" src={ROLE_ICON_GOLD[g.lane]} alt={t(`draftRoom.lane.${g.lane}`)} />
            {g.cols.map((col) => (
              <div className="gcol" key={col.game}>
                {cell(col.A)}
                {cell(col.B)}
              </div>
            ))}
          </div>
        ))}
      </div>
      <span className="cnt">{t('draftRoom.recap.count', { count: total })}</span>
      {onToggle && <button type="button" className="rtoggle" aria-expanded={!collapsed} onClick={onToggle}>{collapsed ? t('draftRoom.recap.expand') : t('draftRoom.recap.reduce')}</button>}
    </div>
  )
}

// ------------------------------------------------------------------ draft: grid, tools, foot

/** A flag kept for the series in this browser (the collapsed « Injouables »). */
function useStoredFlag(key: string): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => { try { return localStorage.getItem(key) === '1' } catch { return false } })
  const set = (n: boolean) => { setV(n); try { localStorage.setItem(key, n ? '1' : '0') } catch { /* private mode */ } }
  return [v, set]
}

export function DraftCenter({ snap, assets, send, seriesId }: CenterProps) {
  const { t } = useTranslation()
  const help = useHelpCtx()
  const mine = myTeam(snap)
  const turn = snap.turn
  const grace = snap.phase === 'grace'
  const [q, setQ] = useState('')
  const [role, setRole] = useState<Role | null>(null)
  const forTeam: Team = turn ?? mine ?? 'A'
  const status = useMemo(() => championStatusMap(snap, forTeam), [snap, forTeam])
  const myTurn = !!mine && turn === mine && snap.allowed.includes('hover') && !snap.paused
  const hovered = turn ? snap.hover[turn] : null
  const info = stepInfo(snap.step)
  const isBan = info?.type === 'ban'
  const undo = canUndo(snap)
  const [unpCollapsed, setUnpCollapsed] = useStoredFlag(`ascend-draft-unp:${seriesId}`)
  // « Rebannir »: collapsed in the pick phases, reopens by itself at every ban phase; a manual opening lasts until the next phase.
  const [rebanOpen, setRebanOpen] = useState(isBan)
  const wasBan = useRef(isBan)
  useEffect(() => {
    if (wasBan.current !== isBan) { wasBan.current = isBan; setRebanOpen(isBan) }
  }, [isBan])

  const list = useMemo(() => {
    const f = fold(q)
    return snap.options.champions
      .map((k) => ({ key: k, name: assets.name(k) }))
      .filter((c2) => (f ? fold(c2.name).includes(f) || fold(c2.key).includes(f) : true))
      .filter((c2) => (role ? assets.roles(c2.key).includes(role) : true))
      .sort((x, y) => x.name.localeCompare(y.name))
  }, [snap.options.champions, q, role, assets])

  const canLock = myTurn && !!hovered && snap.allowed.includes('lock')
  useEffect(() => {
    if (!canLock) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat) return
      const el = document.activeElement
      // Enter on a button keeps its own meaning; on the page or in the search box it validates.
      if (el && el.tagName === 'BUTTON') return
      e.preventDefault()
      send({ type: 'lock' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canLock, send])

  const oldBans = mine ? snap.oldBans[mine] : []
  return (
    <>
      {grace && <TurnHeader snap={snap} clockOffset={0} kind="grace" />}
      <PenaltyBanner snap={snap} send={send} assets={assets} />
      {grace ? (
        <>
          <RecapBand snap={snap} assets={assets} collapsed={unpCollapsed} onToggle={() => setUnpCollapsed(!unpCollapsed)} />
          <PicksSummary snap={snap} assets={assets} note={undo ? t('draftRoom.grace.canUndo') : t('draftRoom.grace.wait')} />
        </>
      ) : (
        <>
          <div className="tool">
            <label className="search">
              <span aria-hidden>⌕</span>
              <span className="sr-only">{t('draftRoom.grid.search')}</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('draftRoom.grid.search')} aria-label={t('draftRoom.grid.search')} />
            </label>
            <div className="roles" role="group" aria-label={t('draftRoom.grid.roles')}>
              <button type="button" className={`rf${role === null ? ' on' : ''}`} aria-pressed={role === null} onClick={() => setRole(null)}>{t('draftRoom.grid.all')}</button>
              {LANE_LIST.map((r) => (
                <button key={r} type="button" className={`rf${role === r ? ' on' : ''}`} aria-pressed={role === r} aria-label={t(`draftRoom.lane.${r}`)} onClick={() => setRole(role === r ? null : r)}>
                  <img src={ROLE_ICON[r]} alt="" />
                  <span>{t(`draftRoom.laneShort2.${r}`)}</span>
                </button>
              ))}
            </div>
            {mine && (
              <button type="button" className="btn primary validate" disabled={!canLock} onClick={() => send({ type: 'lock' })}>
                ✓ {t('draftRoom.foot.validate')}
              </button>
            )}
          </div>
          <RecapBand snap={snap} assets={assets} collapsed={unpCollapsed} onToggle={() => setUnpCollapsed(!unpCollapsed)} />
          {oldBans.length > 0 && mine && (
            <div className={`reban${rebanOpen ? '' : ' shut'}`}>
              <div className="rh">
                <b>{t('draftRoom.reban.title')}</b>
                <span>{t('draftRoom.reban.sub', { team: teamName(snap, mine) })}</span>
                <button type="button" className="rtoggle" aria-expanded={rebanOpen} onClick={() => setRebanOpen(!rebanOpen)}>{rebanOpen ? t('draftRoom.recap.reduce') : t('draftRoom.recap.expand')}</button>
              </div>
              {rebanOpen && (
                <div className="list">
                  {oldBans.map((c2) => {
                    const st = status.get(c2)
                    const free = !st
                    return (
                      <button key={c2} type="button" className={`rb${hovered === c2 ? ' sel' : ''}`} disabled={!free || !myTurn || !isBan} onClick={() => send({ type: 'hover', champion: c2 })} aria-label={t('draftRoom.reban.one', { name: assets.name(c2) })}>
                        <img src={assets.icon(c2)} alt="" />
                        {assets.name(c2)}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
          <div className="gridwrap">
            <div className="grid" role="listbox" aria-label={t('draftRoom.grid.label')}>
              {list.map((c2) => {
                const st = status.get(c2.key)
                const out = !!st
                const cls = ['c']
                if (out) cls.push('out')
                if (hovered === c2.key) cls.push('sel')
                const hl = help?.result.highlights.get(c2.key)
                if (hl) cls.push('hl', `hl-${hl}`)
                let badge: React.ReactNode = null
                if (st?.kind === 'banned') badge = <span className="x xb">{t('draftRoom.grid.ban')}</span>
                else if (st?.kind === 'picked') badge = <span className={`x ${sideOf(snap, st.team) === 'blue' ? 'pb' : 'pr'}`}>{t('draftRoom.grid.pick')}</span>
                else if (st?.kind === 'burned') badge = <span className="x fx">G{st.game}</span>
                return (
                  <button
                    key={c2.key}
                    type="button"
                    role="option"
                    aria-selected={hovered === c2.key}
                    className={cls.join(' ')}
                    disabled={out || !myTurn}
                    onClick={() => send({ type: 'hover', champion: c2.key })}
                    aria-label={`${c2.name}${st ? ` (${st.kind === 'burned' ? t('draftRoom.grid.burned', { game: st.game }) : st.kind === 'banned' ? t('draftRoom.grid.ban') : t('draftRoom.grid.pick')})` : ''}`}
                  >
                    <span className="ic">
                      <img src={assets.icon(c2.key)} alt="" loading="lazy" />
                      {st?.kind === 'burned' && (
                        <span className="lk" aria-hidden>
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="9" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
                        </span>
                      )}
                      {badge}
                    </span>
                    <span className="nm">{c2.name}</span>
                  </button>
                )
              })}
              {list.length === 0 && <div className="empty-grid">{t('draftRoom.grid.none')}</div>}
            </div>
          </div>
        </>
      )}
    </>
  )
}

// ------------------------------------------------------------------ lanes

/** The picks of both teams in pick order, shown while the 10 s window to undo is open. */
function PicksSummary({ snap, assets, note }: { snap: Snapshot; assets: Assets; note: string }) {
  const { t } = useTranslation()
  const left: Team = teamOnSide(snap, 'blue')
  const right: Team = other(left)
  const g = curGame(snap)
  const l = picksOfGame({ ...g, lanes: { A: null, B: null } }, left)
  const r = picksOfGame({ ...g, lanes: { A: null, B: null } }, right)
  return (
    <div className="mx">
      <div className="mh"><b>{t('draftRoom.grace.title')}</b><span>{note}</span></div>
      {[0, 1, 2, 3, 4].map((i) => (
        <div className="mrow" key={i}>
          <div className="mc" style={{ ['--c' as string]: 'var(--blue)' }}>{l[i] && <img src={assets.icon(l[i])} alt="" />}<div><b>{l[i] ? assets.name(l[i]) : '—'}</b><span>{teamName(snap, left)}</span></div></div>
          <div className="mlane">{`B${i + 1} · R${i + 1}`}</div>
          <div className="mc r" style={{ ['--c' as string]: 'var(--red)' }}>{r[i] && <img src={assets.icon(r[i])} alt="" />}<div><b>{r[i] ? assets.name(r[i]) : '—'}</b><span>{teamName(snap, right)}</span></div></div>
        </div>
      ))}
    </div>
  )
}

export function LaneMatrix({ snap, assets, lanesOverride }: { snap: Snapshot; assets: Assets; lanesOverride: CenterProps['lanesOverride'] }) {
  const { t } = useTranslation()
  const left: Team = teamOnSide(snap, 'blue')
  const right: Team = other(left)
  const order = (tm: Team) => lanesOverride[tm] ?? lanesOf(snap, tm)
  return (
    <div className="mx">
      <div className="mh">
        <b>{t('draftRoom.lanes.matrix')}</b>
        <span>{t('draftRoom.lanes.matrixSub')}</span>
      </div>
      {LANES.map((lane, i) => {
        const l = order(left)[i]
        const r = order(right)[i]
        return (
          <div className="mrow" key={lane}>
            <div className="mc" style={{ ['--c' as string]: 'var(--blue)' }}>
              {l && <img src={assets.icon(l)} alt="" />}
              <div><b>{l ? assets.name(l) : '—'}</b><span>{teamName(snap, left)}</span></div>
            </div>
            <div className="mlane"><img src={ROLE_ICON_GOLD[lane]} alt="" />{t(`draftRoom.lane.${lane}`)}</div>
            <div className="mc r" style={{ ['--c' as string]: 'var(--red)' }}>
              {r && <img src={assets.icon(r)} alt="" />}
              <div><b>{r ? assets.name(r) : '—'}</b><span>{teamName(snap, right)}</span></div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function LanesCenter(p: CenterProps) {
  const { snap, send, clockOffset } = p
  const { t } = useTranslation()
  const mine = myTeam(snap)
  const g = curGame(snap)
  const done = mine ? g.lanesDone[mine] : false
  return (
    <>
      <TurnHeader snap={snap} clockOffset={clockOffset} kind="lanes" />
      <PenaltyBanner snap={snap} send={send} assets={p.assets} />
      <PenaltyNotes snap={snap} />
      <LaneMatrix snap={snap} assets={p.assets} lanesOverride={p.lanesOverride} />
      <div className="foot">
        <span className="note">{mine ? t('draftRoom.lanes.help') : t('draftRoom.lanes.helpWatch')}</span>
        <div className="sp" />
        {mine && (
          <button type="button" className="btn primary lg" disabled={done || !snap.allowed.includes('lanesDone')} onClick={() => send({ type: 'lanesDone' })}>
            {done ? t('draftRoom.lanes.validated') : t('draftRoom.lanes.validate')}
          </button>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ side choice, winner, ready

function Stepper({ snap }: { snap: Snapshot }) {
  const { t } = useTranslation()
  const inSide = snap.phase === 'side'
  const sideDone = !inSide
  return (
    <div className="stp">
      <div className={`st ${sideDone ? 'done' : 'now'}`}>
        <i aria-hidden>{sideDone ? '✓' : 1}</i>{t('draftRoom.step.side')}
        <small>{sideDone ? t('draftRoom.step.sideIs', { team: teamName(snap, 'A'), side: t(sideOf(snap, 'A') === 'blue' ? 'draftRoom.side.blueLc' : 'draftRoom.side.redLc') }) : t('draftRoom.step.noLimit')}</small>
      </div>
      <div className={`st ${snap.phase === 'ready' ? 'now' : inSide ? '' : 'done'}`}><i aria-hidden>2</i>{t('draftRoom.step.ready')}</div>
      <div className="st"><i aria-hidden>3</i>{t('draftRoom.step.draft')}</div>
    </div>
  )
}

function pickNumbers(side: 'blue' | 'red'): number[] {
  let n = 0
  const out: number[] = []
  for (const s of SEQUENCE) if (s.type === 'pick') { n++; if (s.side === side) out.push(n) }
  return out
}

function WinnerFlow({ snap, send }: { snap: Snapshot; send: CenterProps['send'] }) {
  const { t } = useTranslation()
  const mine = myTeam(snap)
  const claim = snap.winnerClaim
  const prev = snap.game - 1
  const names = { A: teamName(snap, 'A'), B: teamName(snap, 'B') }
  const canAnswer = !!mine
  return (
    <div className="panel">
      <div className="pt1">{t('draftRoom.winner.title', { game: prev })}</div>
      <p>{t('draftRoom.winner.help')}</p>
      {snap.winnerProposal && snap.tonRole === 'holderA' && !claim && (
        <div className="wprop" role="status">
          <span>{t('draftRoom.winner.proposal', { team: names[snap.winnerProposal.winner] })}</span>
          <button type="button" className="btn primary" onClick={() => send({ type: 'confirmWinner' })}>{t('draftRoom.winner.confirm')}</button>
        </div>
      )}
      <div className="sides">
        {(['A', 'B'] as const).map((tm) => {
          const color = sideColor(sideOf(snap, tm))
          const claimed = claim?.winner === tm
          return (
            <div key={tm} className={`sd2${claim && !claimed ? ' off' : ''}`} style={{ ['--c' as string]: color }}>
              <div className="big" style={{ fontSize: 'clamp(28px,3.4vw,44px)' }}>{names[tm]}</div>
              <div className="sm">{claimed ? t('draftRoom.winner.claimed', { team: names[claim!.by] }) : t('draftRoom.winner.score', { n: snap.score[tm] })}</div>
              {canAnswer && !claim && (
                <button type="button" className="btn primary lg" onClick={() => send({ type: 'declareWinner', winner: tm })}>{t('draftRoom.winner.won', { team: names[tm] })}</button>
              )}
              {canAnswer && claim && claim.by !== mine && claimed && (
                <button type="button" className="btn primary lg" onClick={() => send({ type: 'confirmWinner' })}>{t('draftRoom.winner.confirm')}</button>
              )}
              {canAnswer && claim && claim.by !== mine && !claimed && (
                <button type="button" className="btn lg" onClick={() => send({ type: 'declareWinner', winner: tm })}>{t('draftRoom.winner.disagree')}</button>
              )}
            </div>
          )
        })}
      </div>
      <p>{claim ? (claim.by === mine ? t('draftRoom.winner.waitOther') : t('draftRoom.winner.otherSaid', { team: names[claim.by], winner: names[claim.winner] })) : mine ? t('draftRoom.winner.askMine') : t('draftRoom.winner.askWatch')}</p>
    </div>
  )
}

export function SideCenter({ snap, assets, send }: CenterProps) {
  const { t } = useTranslation()
  const mine = myTeam(snap)
  const chooser = sideChooser(snap)
  const allowed = snap.allowed.includes('chooseSide')
  return (
    <>
      <Stepper snap={snap} />
      {snap.needWinner ? (
        <WinnerFlow snap={snap} send={send} />
      ) : (
        <div className="panel">
          <div className="pt1">
            {chooser
              ? t(chooser === mine ? 'draftRoom.side.titleMine' : 'draftRoom.side.title', { team: teamName(snap, chooser), game: snap.game - 1 })
              : t('draftRoom.side.titleNone')}
          </div>
          <p>{mine === chooser ? t('draftRoom.side.helpMine', { game: snap.game }) : t('draftRoom.side.help', { team: chooser ? teamName(snap, chooser) : '' })}</p>
          <div className="sides">
            {(['blue', 'red'] as const).map((sd) => {
              const nums = pickNumbers(sd)
              return (
                <div key={sd} className={`sd2${!allowed ? ' off' : ''}`} style={{ ['--c' as string]: sideColor(sd) }}>
                  <div className="big">{t(sd === 'blue' ? 'draftRoom.side.blue' : 'draftRoom.side.red')}</div>
                  <div className="sm opt">{t(sd === 'blue' ? 'draftRoom.side.blueSub' : 'draftRoom.side.redSub')}</div>
                  <small className="l">{t('draftRoom.side.order')}</small>
                  <div className="ord" aria-label={t('draftRoom.side.order')}>
                    {Array.from({ length: 10 }, (_, i) => <i key={i} className={nums.includes(i + 1) ? 'me' : ''}>{i + 1}</i>)}
                  </div>
                  {allowed && <button type="button" className="btn primary lg" onClick={() => send({ type: 'chooseSide', side: sd })}>{t(sd === 'blue' ? 'draftRoom.side.chooseBlue' : 'draftRoom.side.chooseRed')}</button>}
                </div>
              )
            })}
          </div>
        </div>
      )}
      <RecapBand snap={snap} assets={assets} big />
    </>
  )
}

export function ReadyCenter({ snap, assets, send }: CenterProps) {
  const { t } = useTranslation()
  const mine = myTeam(snap)
  const [accept, setAccept] = useState(false)
  const iAmReady = !!mine && snap.ready[mine]
  const other_ = mine ? other(mine) : null
  const firstGame = snap.game === 1
  const proposed = snap.penalties.proposed
  const penaltiesText = snap.penalties.active === true ? t('draftRoom.rules.penOn') : snap.penalties.active === false || !proposed ? t('draftRoom.rules.penOff') : t('draftRoom.rules.penAsk')
  const timer = snap.options.timerSec === null ? t('draftRoom.rules.noTimer') : t('draftRoom.rules.timer', { sec: snap.options.timerSec })
  const fearless = snap.options.fearless === 'complet' ? t('draftRoom.rules.fearlessFull') : snap.options.fearless === 'souple' ? t('draftRoom.rules.fearlessSoft') : t('draftRoom.rules.fearlessNone')
  const format = snap.options.format === 'libre' ? t('draftRoom.rules.formatFree', { n: snap.totalGames }) : snap.options.format.toUpperCase()
  const bothReady = snap.ready.A && snap.ready.B
  const grow = recapGames(snap).length === 0
  return (
    <>
      <Stepper snap={snap} />
      <div className="panel">
        <div className="pt1">{t('draftRoom.ready.title', { game: snap.game })}</div>
        <p>{t('draftRoom.ready.help')}</p>
        <div className="rules">
          <div className="rule"><span>{t('draftRoom.rules.format')}</span><b>{fearless} · {format}</b></div>
          <div className="rule"><span>{t('draftRoom.rules.timerLabel')}</span><b>{timer}</b></div>
          <div className="rule"><span>{t('draftRoom.rules.sides')}</span><b>{teamName(snap, 'A')} {t(sideOf(snap, 'A') === 'blue' ? 'draftRoom.side.blueLc' : 'draftRoom.side.redLc')} · {teamName(snap, 'B')} {t(sideOf(snap, 'B') === 'blue' ? 'draftRoom.side.blueLc' : 'draftRoom.side.redLc')}</b></div>
        </div>
        {firstGame && proposed ? (
          <div className={`chk${grow ? ' grow' : ''}`}>
            {mine && !iAmReady ? (
              <button type="button" className={`bx${accept ? '' : ' no'}`} role="checkbox" aria-checked={accept} aria-label={t('draftRoom.pen.accept')} onClick={() => setAccept((a) => !a)} style={{ cursor: 'pointer' }}>{accept ? '✓' : ''}</button>
            ) : (
              <div className={`bx${snap.penalties.accept[mine ?? 'A'] && iAmReady ? '' : ' no'}`} aria-hidden>{iAmReady && mine && snap.penalties.accept[mine] ? '✓' : ''}</div>
            )}
            <div>
              <b>{t('draftRoom.pen.proposedTitle')}</b>
              <p>{t('draftRoom.pen.proposedHelp')}</p>
              <div className="agr">
                {(['A', 'B'] as const).map((tm) => (
                  <span key={tm} className={`pillx${snap.ready[tm] && snap.penalties.accept[tm] ? ' ok' : ''}`}>
                    {snap.ready[tm] ? (snap.penalties.accept[tm] ? `✓ ${t('draftRoom.pen.accepts', { team: teamName(snap, tm) })}` : t('draftRoom.pen.declines', { team: teamName(snap, tm) })) : t('draftRoom.pen.waits', { team: teamName(snap, tm) })}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className={`chk${grow ? ' grow' : ''}`}>
            <div className="bx no" aria-hidden>{snap.penalties.active ? '✓' : ''}</div>
            <div><b>{penaltiesText}</b><p>{t('draftRoom.pen.stateHelp')}</p></div>
          </div>
        )}
        <PenaltyNotes snap={snap} />
        <RecapBand snap={snap} assets={assets} big />
        <div className="readybar">
          <span className="st">
            {bothReady
              ? t('draftRoom.ready.starting')
              : iAmReady
                ? t('draftRoom.ready.waitOther', { me: teamName(snap, mine!), other: teamName(snap, other_!) })
                : mine
                  ? t('draftRoom.ready.askMine')
                  : t('draftRoom.ready.watch', { a: snap.ready.A ? '✓' : '…', b: snap.ready.B ? '✓' : '…', an: teamName(snap, 'A'), bn: teamName(snap, 'B') })}
          </span>
          {mine && (
            <button type="button" className="btn primary lg" disabled={iAmReady || !snap.allowed.includes('ready')} onClick={() => send(firstGame && proposed ? { type: 'ready', acceptPenalties: accept } : { type: 'ready' })}>
              {iAmReady ? `✓ ${t('draftRoom.col.ready')}` : t('draftRoom.ready.go')}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ playing, ended

export function PlayingCenter(p: CenterProps) {
  const { snap, send } = p
  const { t } = useTranslation()
  const [confirm, setConfirm] = useState(false)
  const holder = snap.allowed.includes('nextGame')
  return (
    <>
      <div className="turn" style={{ ['--c' as string]: 'var(--accent)' }}>
        <div className="who">
          <div className="ph">{t('draftRoom.playing.header', { game: snap.game, total: snap.totalGames })}</div>
          <div className="act">{t('draftRoom.playing.title', { game: snap.game })}</div>
        </div>
        <div className="stepn" style={{ width: 150 }}>
          <b>{snap.score.A} – {snap.score.B}</b>
          <span>{t('draftRoom.col.series')}</span>
        </div>
      </div>
      <PenaltyNotes snap={snap} />
      <LaneMatrix snap={snap} assets={p.assets} lanesOverride={p.lanesOverride} />
      <div className="foot">
        <span className="note">{t('draftRoom.playing.auto')}</span>
        <div className="sp" />
        {holder && (confirm ? (
          <>
            <span className="st">{t('draftRoom.playing.confirmAsk')}</span>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>{t('draftRoom.playing.cancel')}</button>
            <button type="button" className="btn primary" onClick={() => { setConfirm(false); send({ type: 'nextGame' }) }}>{t('draftRoom.playing.confirm')}</button>
          </>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirm(true)}>{t('draftRoom.playing.next')}</button>
        ))}
      </div>
    </>
  )
}

export function EndedCenter({ snap, assets }: CenterProps) {
  const { t } = useTranslation()
  const lines = snap.history.filter((h) => h.kind === 'undo' || h.kind === 'penalty')
  const winner: Team | null = snap.score.A === snap.score.B ? null : snap.score.A > snap.score.B ? 'A' : 'B'
  return (
    <div className="panel">
      <div className="center">
        <div className="pt1">{t('draftRoom.ended.title')}</div>
        <div className="score-big mono">{snap.score.A} – {snap.score.B}</div>
        <p>{winner ? t('draftRoom.ended.won', { team: teamName(snap, winner) }) : t('draftRoom.ended.noWinner')}</p>
        <p style={{ color: 'var(--low)' }}>{t('draftRoom.ended.help')}</p>
      </div>
      <RecapBand snap={snap} assets={assets} big all />
      {lines.length > 0 && (
        <ul className="hist" aria-label={t('draftRoom.ended.history')} style={{ flex: 'none', maxHeight: 140 }}>
          {lines.map((h, i) => (
            <li key={i}>
              {h.kind === 'undo'
                ? t('draftRoom.ended.undo', { game: h.game, team: teamName(snap, h.team as Team), champion: assets.name(h.champion) || '—' })
                : t('draftRoom.ended.penalty', { game: h.game, team: teamName(snap, h.team as Team) })}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
