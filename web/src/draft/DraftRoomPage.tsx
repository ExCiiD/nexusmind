import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import './draftRoom.css'
import { TeamColumn, teamName } from './Board'
import { DraftCenter, EndedCenter, LanesCenter, PlayingCenter, ReadyCenter, SideCenter } from './Center'
import { ReviewCenter } from './Review'
import type { CenterProps } from './Center'
import { curGame, isOver, myTeam, other, picksOfGame, prefillLanes, teamOnSide } from './derive'
import type { Team } from './derive'
import type { Snapshot } from './client'
import { useAssets } from './parts'
import { freshMemberJwt, useDraftRoom } from './useDraftRoom'
import { HolderSheet, MemberStrip } from './Holder'
import { useOpponentRoster } from './Roster'
import { HelpMenu } from './HelpBubbles'
import { HelpContext, useHelp } from './useHelp'

const BEAT_MS = 1600
const ERROR_MS = 5000

function AscendMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M12 3 4 21M12 3l8 18M7.5 14h9" />
    </svg>
  )
}

function Full({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="full">
      <div className="card" role="status">
        <b>{title}</b>
        <p>{text}</p>
        {action}
      </div>
    </div>
  )
}

function LangButton() {
  const { i18n, t } = useTranslation()
  const fr = i18n.language.startsWith('fr')
  return (
    <button type="button" className="btn" onClick={() => void i18n.changeLanguage(fr ? 'en' : 'fr')} aria-label={t('draftRoom.top.langSwitch')} title={t('draftRoom.top.langSwitch')}>
      {fr ? 'EN' : 'FR'}
    </button>
  )
}

function TopBar({ snap, status, error, onSheet, onPause }: { snap: Snapshot | null; status: string; error: string | null; onSheet?: () => void; onPause?: () => void }) {
  const { t } = useTranslation()
  const tabs = snap ? Array.from({ length: snap.totalGames }, (_, i) => i + 1) : []
  const role = snap?.tonRole
  return (
    <header className="top">
      <div className="brand">
        <AscendMark />
        <b>Ascend</b>
        <span>{t('draftRoom.top.brand')}</span>
      </div>
      {snap && (
        <>
          <div className="vr" />
          {snap.context?.event && <EventChip ev={snap.context.event} />}
          <nav className="series" aria-label={t('draftRoom.top.series')}>
            <span className="fmt">
              {snap.options.fearless === 'aucun' ? '' : `${t('draftRoom.top.fearless')} · `}
              {snap.options.format === 'libre' ? t('draftRoom.rules.formatFree', { n: snap.totalGames }) : snap.options.format.toUpperCase()}
            </span>
            {tabs.map((n) => {
              const g = snap.games[n - 1]
              const isNow = n === snap.game && !isOver(snap)
              const done = n < snap.game || (isOver(snap) && n <= snap.game)
              const wSide = g?.winner ? (g.winner === 'A' ? g.sideA : g.sideA === 'blue' ? 'red' : 'blue') : null
              const cls = ['g', isNow ? 'now' : done ? `done ${wSide === 'blue' ? 'b' : wSide === 'red' ? 'r' : ''}` : 'todo'].join(' ')
              return <span key={n} className={cls} aria-current={isNow ? 'step' : undefined}>G{n}</span>
            })}
          </nav>
        </>
      )}
      <div className="sp" />
      {snap && (
        <span className="chip" title={t('draftRoom.top.penaltiesTitle')}>
          {snap.penalties.active === true ? t('draftRoom.top.penOn') : snap.penalties.active === false || !snap.penalties.proposed ? t('draftRoom.top.penOff') : t('draftRoom.top.penAsk')}
        </span>
      )}
      {error ? (
        <span className="chip warn" role="alert">{error}</span>
      ) : status !== 'open' && snap ? (
        <span className="chip warn" role="status">{t('draftRoom.top.reconnecting')}</span>
      ) : null}
      {snap && role && (
        <span className={`chip${role === 'holderA' ? ' holder' : ''}`}>
          {role === 'holderA' && <i className="dot" aria-hidden />}
          {role === 'holderA'
            ? t('draftRoom.role.holder')
            : role === 'memberA'
              ? t('draftRoom.role.member')
              : role === 'captainB'
                ? t('draftRoom.role.captain', { team: teamName(snap, 'B') })
                : t('draftRoom.role.spectator')}
        </span>
      )}
      {snap && snap.tonRole === 'holderA' && !isOver(snap) && (
        <>
          <HelpMenu />
          {snap.phase === 'draft' && (
            <button type="button" className="btn" onClick={onPause} aria-pressed={snap.paused}>{snap.paused ? t('draftRoom.holder.resume') : t('draftRoom.holder.pause')}</button>
          )}
          <button type="button" className="btn" onClick={onSheet}>{t('draftRoom.holder.manage')}</button>
        </>
      )}
      <LangButton />
    </header>
  )
}

/** « Scrim · jeu. 12 déc. · 21:00 »: the kind and the date for everybody, the title for team A only (the server sends it to them). */
function EventChip({ ev }: { ev: { kind: string; startsAt: string; title?: string } }) {
  const { t, i18n } = useTranslation()
  const d = new Date(ev.startsAt)
  const date = d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const hour = d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  const kind = i18n.exists(`draftRoom.event.${ev.kind}`) ? t(`draftRoom.event.${ev.kind}`) : t('draftRoom.event.other')
  return (
    <span className="chip evt" title={ev.title}>
      <b>{kind}</b>
      <i>·</i>
      <span>{date}</span>
      <i>·</i>
      <span>{hour}</span>
    </span>
  )
}

/** Plays the heartbeat on the validated slot, once, for the time of the animation, then lets go. */
function useActiveBeat(beat: { game: number; step: number; at: number } | null, game: number): { step: number; at: number } | null {
  const [active, setActive] = useState<{ step: number; at: number } | null>(null)
  useEffect(() => {
    if (!beat || beat.game !== game) { setActive(null); return }
    setActive({ step: beat.step, at: beat.at })
    const h = setTimeout(() => setActive(null), BEAT_MS)
    return () => clearTimeout(h)
  }, [beat, game])
  return active
}

export function DraftRoomPage() {
  const { seriesId = '' } = useParams()
  const { t, i18n } = useTranslation()
  const room = useDraftRoom(seriesId)
  const { snap, status, send } = room
  const assets = useAssets()
  const beat = useActiveBeat(room.beat, snap?.game ?? 0)
  const [override, setOverride] = useState<Record<Team, string[] | null>>({ A: null, B: null })
  const prefilled = useRef<number>(0)
  const [sheet, setSheet] = useState(false)
  const opponent = useOpponentRoster(seriesId, snap?.tonRole === 'holderA')
  const closeSheet = useCallback(() => setSheet(false), [])
  // The help (spec 6.3, 6.5, 6.8) exists for the holder of team A only and is computed in this browser.
  const help = useHelp(snap, seriesId, send)

  useEffect(() => { document.title = snap ? `${snap.options.teamAName} vs ${snap.options.teamBName} · Ascend Drafter` : 'Ascend Drafter' }, [snap])

  // The lanes the person has moved stay on screen until the server's snapshot agrees.
  const onLanes = useCallback((team: Team) => (order: string[]) => {
    setOverride((o) => ({ ...o, [team]: order }))
    send({ type: 'lanes', ordre: order })
  }, [send])
  useEffect(() => {
    if (!snap) return
    setOverride((o) => {
      let changed = false
      const next = { ...o }
      for (const tm of ['A', 'B'] as const) {
        const served = curGame(snap).lanes[tm]
        if (o[tm] && (snap.phase !== 'lanes' || (served && served.join() === o[tm]!.join()))) { next[tm] = null; changed = true }
      }
      return changed ? next : o
    })
  }, [snap])

  // The server prefills the lanes in pick order; the client improves it once with the likely lane of each champion (spec 5.5).
  // Only while the placement is still the untouched pick order, and once per game and tab: a reload or a reconnection must
  // never undo what the person has placed.
  useEffect(() => {
    if (!snap || snap.phase !== 'lanes') return
    const mine = myTeam(snap)
    if (!mine || prefilled.current === snap.game) return
    const g = curGame(snap)
    const served = g.lanes[mine]
    if (!served || g.lanesDone[mine]) return
    prefilled.current = snap.game
    const flag = `ascend-draft-prefill:${seriesId}:${snap.game}:${mine}`
    try {
      if (sessionStorage.getItem(flag)) return
      sessionStorage.setItem(flag, '1')
    } catch { /* no storage: the pick-order check below still protects the placement */ }
    const pickOrder = picksOfGame({ ...g, lanes: { A: null, B: null } }, mine)
    if (served.join() !== pickOrder.join()) return
    const better = prefillLanes(served, assets.roles)
    if (better.join() !== served.join()) onLanes(mine)(better)
  }, [snap, assets, onLanes, seriesId])

  const errorText = useMemo(() => {
    if (!room.error) return null
    const k = `draftRoom.err.${room.error.code}`
    return i18n.exists(k) ? t(k) : t('draftRoom.err.generic')
  }, [room.error, t, i18n])
  const [shownError, setShownError] = useState<string | null>(null)
  useEffect(() => {
    if (!room.error || !errorText) return
    setShownError(errorText)
    const h = setTimeout(() => setShownError(null), ERROR_MS)
    return () => clearTimeout(h)
  }, [room.error, errorText])

  if (!snap) {
    return (
      <div className="dr">
        <TopBar snap={null} status={status} error={null} />
        {status === 'forbidden' ? (
          <Full title={t('draftRoom.gate.forbiddenTitle')} text={t('draftRoom.gate.forbiddenText')} action={<Link className="btn primary" to="/">{t('draftRoom.gate.signIn')}</Link>} />
        ) : status === 'gone' ? (
          <Full title={t('draftRoom.gate.goneTitle')} text={t('draftRoom.gate.goneText')} />
        ) : (
          <Full title={t(status === 'reconnecting' ? 'draftRoom.gate.retryTitle' : 'draftRoom.gate.loadingTitle')} text={t(status === 'reconnecting' ? 'draftRoom.gate.retryText' : 'draftRoom.gate.loadingText')} />
        )}
      </div>
    )
  }

  const left: Team = teamOnSide(snap, 'blue')
  const right: Team = other(left)
  const props: CenterProps = { snap, assets, clockOffset: room.clockOffset, seriesId, send, lanesOverride: override }
  let center: React.ReactNode
  switch (snap.phase) {
    case 'side': center = <SideCenter {...props} />; break
    case 'ready': center = <ReadyCenter {...props} />; break
    case 'draft':
    case 'grace': center = <DraftCenter {...props} />; break
    case 'lanes': center = <LanesCenter {...props} />; break
    case 'playing': center = <PlayingCenter {...props} />; break
    case 'review':
    case 'recorded': center = <ReviewCenter {...props} />; break
    default: center = <EndedCenter {...props} />
  }
  const col = (team: Team) => <TeamColumn team={team} snap={snap} assets={assets} beat={beat} lanesOverride={override[team]} onLanes={onLanes(team)} opponent={team === 'B' ? opponent : null} clockOffset={room.clockOffset} send={send} />
  return (
    <HelpContext.Provider value={help}>
    <div className="dr">
      <TopBar snap={snap} status={status} error={shownError} onSheet={() => setSheet(true)} onPause={() => send({ type: snap.paused ? 'resume' : 'pause' })} />
      <main className="board">
        {col(left)}
        <div className="mid">
          {snap.tonRole === 'memberA' && <MemberStrip snap={snap} send={send} freshJwt={freshMemberJwt} />}
          {center}
        </div>
        {col(right)}
      </main>
      {sheet && snap.tonRole === 'holderA' && <HolderSheet snap={snap} seriesId={seriesId} links={room.links} clockOffset={room.clockOffset} send={send} onClose={closeSheet} />}
    </div>
    </HelpContext.Provider>
  )
}
