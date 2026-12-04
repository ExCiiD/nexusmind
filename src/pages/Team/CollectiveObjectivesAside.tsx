/**
 * Lot 20 · Objectifs (maquette v2/46-stats-coach-4-objectifs, rév. 2): the right column beside the tiles' detail. From the
 * session sheets' team figures over the same filters (collectiveStatsCore.sessionSheets):
 *  - « Préparation par objectif » (prio included): taken over read, the side lane's prio, the wards of the 60 s before;
 *  - the crossmap: objectives given up, traded / justified / without a trade, then « Par objectif cédé » with the Riot
 *    icons (rév. 2: in place of the « sans échange par session » curve).
 * Every moment is reviewed from Sessions d'équipe › À revoir, never here.
 */
import { useTranslation } from 'react-i18next'
import { GameIcon } from '@/components/GameIcon'
import type { SheetTeamFigures } from '@/lib/collectiveStatsCore'
import type { SetupKind } from '@/lib/teamCollectiveStatsCore'
import { nf } from '@/lib/format'
import { objectivesAsideFigures } from '@/lib/objectivesAsideView'
import { Card } from './CollectiveDetail'

const dash = '—'
const KIND_ICON: Record<SetupKind, 'dragon' | 'elder' | 'grubs' | 'herald' | 'baron'> = { dragon: 'dragon', elder: 'elder', grubs: 'grubs', herald: 'herald', baron: 'baron' }

export function ObjectivesAside({ team }: { team: SheetTeamFigures | null | undefined }) {
  const { t } = useTranslation()
  const kindName = (k: SetupKind) => {
    switch (k) {
      case 'dragon': return t('team.lot20.obj.dragons')
      case 'elder': return t('team.lot20.obj.elder')
      case 'grubs': return t('team.lot20.obj.grubs')
      case 'herald': return t('team.lot20.obj.herald')
      case 'baron': return t('team.lot20.obj.baron')
    }
  }
  const { prep, cross, given, topExcuse, lost } = objectivesAsideFigures(team)
  const excuse = (r: string | null) => {
    switch (r) {
      case 'outnumbered': return t('team.lot20.cross.why.outnumbered')
      case 'jungle-out': return t('team.lot20.cross.why.jungleOut')
      case 'jungle-away': return t('team.lot20.cross.why.jungleAway')
      case 'garbage': return t('team.lot20.cross.why.garbage')
      default: return null
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-3" data-objectives-aside>
      <Card title={t('team.lot20.prep.title')} hint={<span title={t('team.lot20.prep.note')} className="cursor-help underline decoration-dotted underline-offset-2">{t('team.lot20.prep.hint')}</span>}>
        {!prep.length ? <p className="mt-1 text-xs text-ink-low">{t('team.lot20.prep.none')}</p> : (
          <>
            <table className="mt-1 w-full text-[13px]">
              <thead>
                <tr className="text-left text-[11px] text-ink-low">
                  <th scope="col" className="py-1 font-medium">{t('team.lot20.prep.objective')}</th>
                  <th scope="col" className="py-1 text-right font-medium">{t('team.lot20.prep.taken')}</th>
                  <th scope="col" className="py-1 text-right font-medium">{t('team.lot20.prep.prio')}</th>
                  <th scope="col" className="py-1 text-right font-medium">{t('team.lot20.prep.wards')}</th>
                </tr>
              </thead>
              <tbody>
                {prep.map((k) => {
                  return (
                    <tr key={k.kind} className="h-[30px] border-t border-rule/60">
                      <th scope="row" className="text-left font-semibold text-ink-hi"><span className="flex items-center gap-2"><GameIcon kind={KIND_ICON[k.kind]} size={16} />{kindName(k.kind)}</span></th>
                      <td className="text-right tabular-nums text-ink-hi">{k.taken} / {k.total}</td>
                      <td className="text-right tabular-nums text-ink-hi">{k.prioPct == null ? dash : `${k.prioPct} %`}</td>
                      <td className="text-right tabular-nums text-ink-hi">{k.wards == null ? dash : nf(k.wards, 1)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )}
      </Card>
      <Card title={t('team.lot20.cross.title')} hint={cross ? t('team.lot20.cross.hint', { count: given }) : undefined} className="min-h-0 flex-1">
        {!cross || given === 0 ? <p className="mt-1 text-xs text-ink-low">{t('team.lot20.cross.none')}</p> : (
          <div className="flex min-h-0 flex-1 flex-col">
            <dl className="mt-1">
              {([['traded', cross.traded, t('team.lot20.cross.tradedHint')], ['justified', cross.justified, excuse(topExcuse) ?? t('team.lot20.cross.justifiedHint')], ['noTrade', cross.noTrade, t('team.lot20.cross.noTradeHint')]] as const).map(([k, n, hint]) => (
                <div key={k} className="flex h-[30px] items-center gap-3 border-b border-rule/60 text-[13px]">
                  <dd className={k === 'noTrade' && n > 0 ? 'w-5 font-semibold tabular-nums text-grave' : k === 'traded' ? 'w-5 font-semibold tabular-nums text-win' : 'w-5 font-semibold tabular-nums text-link'}>{n}</dd>
                  <dt className="min-w-0 truncate text-ink-hi">
                    {k === 'traded' ? t('team.lot20.cross.traded') : k === 'justified' ? t('team.lot20.cross.justified') : t('team.lot20.cross.noTrade')}
                    <span className="ml-1.5 text-xs text-ink-low">· {hint}</span>
                  </dt>
                </div>
              ))}
            </dl>
            {lost.length > 0 && (
              <>
                <p className="mt-2.5 text-xs font-semibold text-brand">{t('team.lot20.cross.byObjective')}</p>
                <dl>
                  {lost.map((k) => (
                    <div key={k.kind} className="flex h-[30px] items-center gap-3 border-b border-rule/60 text-[13px] last:border-b-0">
                      <dt className="flex min-w-0 flex-1 items-center gap-2 text-ink-hi"><GameIcon kind={KIND_ICON[k.kind]} size={16} />{kindName(k.kind)}</dt>
                      <dd className="font-semibold tabular-nums text-ink-hi">{k.lost}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
            <p className="mt-auto pt-2 text-[11px] text-ink-low">{t('team.lot20.cross.review')}</p>
          </div>
        )}
      </Card>
    </div>
  )
}
