// Drafter lot 6 (front), spec 5.8: after the last game the room opens « Vérifier les lanes »: game by game, the 5 champions of
// each team on TOP to SUPPORT, with the manipulation of 5.5 (drag and drop and swap, two clicks, Alt + arrows). Each team
// corrects its own lanes; the holder corrects both teams (B's correction is noted « corrigé par A »). Games whose lanes were
// not validated come first. « Ranger dans le journal » (holder) files the series; once filed the room is frozen.
import { useEffect, useMemo, useState } from 'react'
import type { DragEvent, KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LANES, myTeam, other, sideOf, swapLanes } from './derive'
import type { Team } from './derive'
import type { CenterProps } from './Center'
import { teamName } from './Board'
import { ROLE_ICON_GOLD } from './parts'
import type { Assets } from './parts'

type GameRec = CenterProps['snap']['games'][number] & { lanesUnvalidated?: { A: boolean; B: boolean }; fixedByA?: { A: boolean; B: boolean } }

function LaneList({ names, editable, color, assets, onMove, label }: { names: string[]; editable: boolean; color: string; assets: Assets; onMove: (next: string[]) => void; label: string }) {
  const { t } = useTranslation()
  const [from, setFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const move = (a: number, b: number) => { if (editable && a !== b) onMove(swapLanes(names, a, b)) }
  const onKey = (e: KeyboardEvent, i: number) => {
    if (!editable) return
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const to = i + (e.key === 'ArrowUp' ? -1 : 1); if (to >= 0 && to < 5) move(i, to) }
    if (e.key === 'Escape') setPicked(null)
  }
  const onDrop = (e: DragEvent, i: number) => {
    e.preventDefault()
    const a = Number(e.dataTransfer.getData('text/plain'))
    setFrom(null); setOver(null)
    if (Number.isInteger(a)) move(a, i)
  }
  return (
    <div className="rv-list" role="group" aria-label={label}>
      {LANES.map((lane, i) => {
        const c = names[i]
        const cls = ['rv-row']
        if (from === i || picked === i) cls.push('drag')
        if (over === i && from !== null && from !== i) cls.push('drop')
        return (
          <button key={lane} type="button" className={cls.join(' ')} style={{ ['--c' as string]: color }} disabled={!editable} draggable={editable}
            aria-pressed={editable ? picked === i : undefined} aria-keyshortcuts={editable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            aria-label={`${t(`draftRoom.lane.${lane}`)}: ${c ? assets.name(c) : '—'}`}
            onClick={() => { if (!editable) return; if (picked === null) setPicked(i); else { move(picked, i); setPicked(null) } }}
            onKeyDown={(e) => onKey(e, i)}
            onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(i)); e.dataTransfer.effectAllowed = 'move'; setFrom(i) }}
            onDragEnd={() => { setFrom(null); setOver(null) }}
            onDragOver={(e) => { if (editable) { e.preventDefault(); setOver(i) } }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => onDrop(e, i)}>
            <img className="rl" src={ROLE_ICON_GOLD[lane]} alt="" />
            <span className="rn">{t(`draftRoom.laneShort.${lane}`)}</span>
            {c && <img className="rc" src={assets.icon(c)} alt="" />}
            <b>{c ? assets.name(c) : '—'}</b>
            {editable && <i aria-hidden>≡</i>}
          </button>
        )
      })}
    </div>
  )
}

export function ReviewCenter({ snap, assets, send, seriesId }: CenterProps) {
  const { t, i18n } = useTranslation()
  const mine = myTeam(snap)
  const frozen = snap.phase === 'recorded'
  const open = !frozen && snap.record.status === 'none'
  const games = snap.games as GameRec[]
  // the games with lanes not validated first
  const order = useMemo(() => [...games].sort((a, b) => Number(!!b.lanesUnvalidated?.A || !!b.lanesUnvalidated?.B) - Number(!!a.lanesUnvalidated?.A || !!a.lanesUnvalidated?.B) || a.n - b.n), [games])
  const [sel, setSel] = useState<number>(() => order[0]?.n ?? 1)
  const [local, setLocal] = useState<Record<string, string[]>>({})
  const g = games.find((x) => x.n === sel) ?? games[0]
  const canEdit = (team: Team) => open && !!mine && (mine === 'A' || team === 'B')
  // an optimistic move stays until the server's snapshot has the same lanes
  useEffect(() => {
    setLocal((l) => {
      const next = { ...l }
      let ch = false
      for (const k of Object.keys(l)) {
        const [n, tm] = k.split(':')
        const served = games.find((x) => x.n === Number(n))?.lanes[tm as Team]
        if (!open || (served && served.join() === l[k].join())) { delete next[k]; ch = true }
      }
      return ch ? next : l
    })
  }, [games, open])
  if (!g) return null
  const fix = (team: Team, next: string[]) => {
    setLocal((l) => ({ ...l, [`${g.n}:${team}`]: next }))
    send({ type: 'lanesFix', game: g.n, camp: team, ordre: next })
  }
  const blueTeam: Team = sideOf(snap, 'A') === 'blue' ? 'A' : 'B'
  const cols: Team[] = [blueTeam, other(blueTeam)]
  const unvalidated = (x: GameRec) => !!x.lanesUnvalidated?.A || !!x.lanesUnvalidated?.B
  const autoAt = snap.record.autoAt ? new Date(snap.record.autoAt).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null
  const isMemberA = snap.tonRole === 'holderA' || snap.tonRole === 'memberA'
  const sideOfTeam = (team: Team) => (g.sideA === 'blue' ? (team === 'A' ? 'blue' : 'red') : team === 'A' ? 'red' : 'blue')

  return (
    <div className="panel rv">
      <div className="rv-head">
        <div className="pt1">{frozen ? t('draftRoom.review.recordedTitle') : t('draftRoom.review.title')}</div>
        <div className="rv-score mono">{snap.score.A} – {snap.score.B}</div>
      </div>
      <p>{frozen ? t('draftRoom.review.recordedHelp') : snap.record.status === 'pending' ? t('draftRoom.review.pending') : mine === 'A' ? t('draftRoom.review.helpHolder') : mine === 'B' ? t('draftRoom.review.helpCaptain') : t('draftRoom.review.helpWatch')}</p>
      <div className="rv-tabs" role="tablist" aria-label={t('draftRoom.review.games')}>
        {order.map((x) => (
          <button key={x.n} type="button" role="tab" aria-selected={x.n === g.n} className={`rv-tab${x.n === g.n ? ' on' : ''}`} onClick={() => setSel(x.n)}>
            G{x.n}
            {!frozen && unvalidated(x) && <span className="warn" title={t('draftRoom.review.unvalidated')}>{t('draftRoom.review.unvalidatedShort')}</span>}
          </button>
        ))}
      </div>
      <div className="rv-cols">
        {cols.map((team) => {
          const served = g.lanes[team]
          const names = local[`${g.n}:${team}`] ?? served
          const color = `var(--${sideOfTeam(team) === 'blue' ? 'blue' : 'red'})`
          const bad = !frozen && !!g.lanesUnvalidated?.[team]
          return (
            <section key={team} className={`rv-team${bad ? ' bad' : ''}`} style={{ ['--c' as string]: color }} aria-label={teamName(snap, team)}>
              <header>
                <b>{teamName(snap, team)}</b>
                <span>{sideOfTeam(team) === 'blue' ? t('draftRoom.col.blueTeam') : t('draftRoom.col.redTeam')}</span>
                {bad && <em className="warn">{t('draftRoom.review.unvalidated')}</em>}
                {g.fixedByA?.[team] && <em className="fixedby">{t('draftRoom.review.fixedByA')}</em>}
              </header>
              {names && names.length === 5 ? (
                <LaneList names={names} editable={canEdit(team)} color={color} assets={assets} onMove={(n) => fix(team, n)} label={teamName(snap, team)} />
              ) : (
                <p className="rv-none">{t('draftRoom.review.noLanes')}</p>
              )}
            </section>
          )
        })}
      </div>
      <div className="rv-foot">
        {frozen ? (
          <>
            <span className="rv-ok">✓ {t('draftRoom.review.recordedBadge')}</span>
            {isMemberA && <Link className="btn primary" to={`/team?tab=draft&draftView=journal&series=${encodeURIComponent(`series:${seriesId}`)}`}>{t('draftRoom.review.openJournal')}</Link>}
          </>
        ) : (
          <>
            <span className="note">{autoAt ? t('draftRoom.review.autoAt', { when: autoAt }) : t('draftRoom.review.dragHelp')}</span>
            <span className="sp" />
            {snap.tonRole === 'holderA' && (
              <button type="button" className="btn primary lg" disabled={!snap.allowed.includes('recordSeries') || snap.record.status !== 'none'} onClick={() => send({ type: 'recordSeries' })}>
                {snap.record.status === 'pending' ? t('draftRoom.review.recording') : t('draftRoom.review.record')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
