// Drafter lot 4 (front): the players shown in the side columns before the draft (mockups 6 and 7). Team A's come from the
// room's snapshot (names and lanes, never a Riot ID); the opponent's are read in the holder's own browser from the event,
// with their own Supabase session: they never go through the draft server (spec 1.2).
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sb } from '../supabase'
import { getMatchEvent } from '@/lib/matchEventCore'
import { LANES } from './derive'
import { ROLE_ICON_GOLD } from './parts'

export interface RosterLine { lane: string; name: string; note: string | null; href: string | null; subs: string[] }

const OPP_LANE: Record<string, string> = { TOP: 'TOP', JGL: 'JUNGLE', JUNGLE: 'JUNGLE', MID: 'MID', ADC: 'ADC', SUP: 'SUPPORT', SUPPORT: 'SUPPORT' }

/** The opponent's players for the holder only: the series row gives the event, the event gives the players (RLS decides). */
export function useOpponentRoster(seriesId: string, enabled: boolean): RosterLine[] | null {
  const [lines, setLines] = useState<RosterLine[] | null>(null)
  useEffect(() => {
    if (!enabled) { setLines(null); return }
    let alive = true
    void (async () => {
      try {
        const { data } = await sb.from('draft_series').select('event_id').eq('id', seriesId).maybeSingle()
        const eventId = (data as { event_id?: string | null } | null)?.event_id
        if (!eventId) return
        const detail = await getMatchEvent(sb, eventId)
        const players = detail?.opponent?.players ?? []
        if (!alive) return
        setLines(players.map((p) => ({ lane: OPP_LANE[String(p.role).toUpperCase()] ?? 'TOP', name: (p.riotId ?? '').split('#')[0] || '', note: null, href: p.opggUrl, subs: [] })))
      } catch { /* no event, no access: the column keeps its empty picks */ }
    })()
    return () => { alive = false }
  }, [seriesId, enabled])
  return lines
}

/** One line per lane, the starter first; the other players of the lane are named as subs. */
export function teamARoster(players: { name: string; lane: string; status: 'starter' | 'substitute' }[], starter: string, sub: string): RosterLine[] {
  return LANES.map((lane) => {
    const ofLane = players.filter((p) => p.lane === lane)
    const main = ofLane.find((p) => p.status === 'starter') ?? ofLane[0]
    return { lane, name: main?.name ?? '', note: main ? (main.status === 'starter' ? starter : sub) : null, href: null, subs: ofLane.filter((p) => p !== main).map((p) => p.name) }
  })
}

export function RosterRows({ lines, color, opgg }: { lines: RosterLine[]; color: string; opgg: string }) {
  const { t } = useTranslation()
  const byLane = new Map(lines.map((l) => [l.lane, l]))
  return (
    <div className="picks roster">
      {LANES.map((lane) => {
        const l = byLane.get(lane)
        return (
          <div key={lane} className={'pl-row' + (l?.name ? '' : ' none')} style={{ ['--c' as string]: color }}>
            <img src={ROLE_ICON_GOLD[lane]} alt={t(`draftRoom.lane.${lane}`)} />
            <div className="who2">
              <b>{l?.name || '—'}</b>
              {l && l.subs.length > 0 && <small>{t('draftRoom.roster.subs', { names: l.subs.join(', ') })}</small>}
            </div>
            {l?.href ? <a className="lbl" href={l.href} target="_blank" rel="noopener noreferrer">{opgg}</a> : l?.note ? <span className="lbl">{l.note}</span> : null}
          </div>
        )
      })}
    </div>
  )
}
