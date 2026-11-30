import { useTranslation } from 'react-i18next'
import type { Team } from '@/lib/ipc'
import { championLabel } from '@/lib/statsInsights'
import { cn } from '@/lib/utils'

const LANE_ORDER = ['top', 'jungle', 'mid', 'adc', 'support']
const LANE_LABEL: Record<string, string> = { top: 'Top', jungle: 'Jungle', mid: 'Mid', middle: 'Mid', adc: 'ADC', bottom: 'ADC', support: 'Support', utility: 'Support' }

/** A member's champions over every role (games = the scouted pool's play count), most played first. */
function topChamps(pool: NonNullable<Team['members']>[number]['champPool']) {
  const by = new Map<string, { key: string; games: number; wins: number }>()
  for (const e of pool ?? []) {
    const games = e.playRate ?? 0
    const wins = e.winRate != null ? Math.round((e.winRate / 100) * games) : 0
    const cur = by.get(e.championKey) ?? { key: e.championKey, games: 0, wins: 0 }
    cur.games += games
    cur.wins += wins
    by.set(e.championKey, cur)
  }
  return [...by.values()].filter((c) => c.games > 0).sort((a, b) => b.games - a.games || b.wins - a.wins)
}

/**
 * Scouting on a phone (refonte v2 lot 4, v2/11-tel-scouting.png): the opponent, « À bannir en premier » in one sentence
 * (their most played champion and its wins), one line per player — lane, name, their two most played champions with
 * their games — and where the data comes from. The full scouting stays under it.
 */
export function PhoneScoutSummary({ team, className }: { team: Team; className?: string }) {
  const { t } = useTranslation()
  const members = [...(team.members ?? [])].sort((a, b) => {
    const ia = LANE_ORDER.indexOf(a.role?.toLowerCase()), ib = LANE_ORDER.indexOf(b.role?.toLowerCase())
    return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib)
  })
  const rows = members.map((m) => ({ m, champs: topChamps(m.champPool) }))
  const ban = rows.flatMap(({ m, champs }) => champs.slice(0, 1).map((c) => ({ ...c, role: m.role })))
    .sort((a, b) => b.games - a.games || b.wins - a.wins)[0]
  if (rows.every((r) => r.champs.length === 0)) return null

  return (
    <section className={cn('space-y-4', className)} data-testid="phone-scout-summary">
      <h2 className="t-section">{team.name}</h2>
      {ban && (
        <div className="rounded-md border border-rule bg-surface px-4 py-3">
          <p className="text-xs font-medium text-ink-low">{t('teamV2.scout.banFirst')}</p>
          <p className="mt-1 text-[15px] font-semibold text-ink-hi">
            {championLabel(ban.key)} ({LANE_LABEL[ban.role?.toLowerCase()] ?? ban.role}) · {t('teamV2.scout.games', { count: ban.games })}, {t('teamV2.scout.wins', { count: ban.wins })}
          </p>
        </div>
      )}
      <ul className="divide-y divide-rule border-y border-rule">
        {rows.map(({ m, champs }) => (
          <li key={m.id} className="flex gap-3 py-3">
            <div className="w-[44%] min-w-0">
              <p className="text-xs font-medium text-ink-low">{LANE_LABEL[m.role?.toLowerCase()] ?? m.role}</p>
              <p className="truncate text-[15px] font-semibold text-ink-hi">{m.displayName}</p>
            </div>
            <ul className="min-w-0 flex-1 space-y-1">
              {champs.slice(0, 2).map((c) => (
                <li key={c.key} className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate text-ink-hi">{championLabel(c.key)}</span>
                  <span className="shrink-0 text-[13px] font-medium tabular-nums text-ink">{t('teamV2.scout.games', { count: c.games })}</span>
                </li>
              ))}
              {champs.length === 0 && <li className="text-[13px] text-ink-low">{t('teamV2.scout.notScouted')}</li>}
            </ul>
          </li>
        ))}
      </ul>
      <p className="text-xs font-medium text-ink-low">{t('teamV2.scout.source')}</p>
    </section>
  )
}
