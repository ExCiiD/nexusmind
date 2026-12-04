/**
 * Lot 23 (maquette v2/49-video-1-banniere): at the top of Enregistrements, while replays of the client's patch are not
 * kept yet — « Le patch 16.24 arrive : 12 replays du 16.23 ne seront plus lisibles. Les garder en vidéo ? » when the
 * client downloads the update, a quieter line otherwise — with Choisir les replays, Plus tard (this visit) and « Pas pour
 * ce patch » (kept on this PC); the run going on; or « Trop tard » for replays of a patch already gone. Under it, one band
 * per patch. Nothing shows while REPLAY_KEEP_ENABLED is off.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { hours, nextPatch, patchOf, rowsOf, runOf, totalsBySource } from './keepView'
import { useKeepLabels, useReplayKeep } from './useReplayKeep'

const SKIP_KEY = (patch: string) => `ascend:keep:skip:${patch}`

export function KeepBanner() {
  const { t } = useTranslation()
  const { on, view } = useReplayKeep()
  const labels = useKeepLabels(on ? view : null)
  const patch = view?.clientPatch ?? null
  const [later, setLater] = useState(false)
  const [skipped, setSkipped] = useState(() => (patch ? localStorage.getItem(SKIP_KEY(patch)) === '1' : false))
  if (!on || !view) return null
  const run = runOf(view)
  const live = run.running || run.pending.length > 0
  const toKeep = rowsOf(view.ending.filter((c) => !c.recorded), labels)
  const kept = view.ending.filter((c) => c.recorded).length
  const totals = totalsBySource(toKeep)
  const lostPatch = view.lost[0] ? patchOf(view.lost[0].gameVersion) : null
  const skippedNow = skipped || (patch ? localStorage.getItem(SKIP_KEY(patch)) === '1' : false)
  const offer = toKeep.length > 0 && !later && !skippedNow
  if (!live && !offer && view.lost.length === 0 && toKeep.length === 0) return null

  return (
    <div className="mb-4 space-y-2" data-testid="keep-banner">
      {live ? (
        <Box tone="brand" icon={<Circle className="h-3 w-3 animate-pulse fill-fatale text-fatale" aria-hidden />}
          title={t('keep.banner.running', { rank: run.rank, total: run.total })} body={t('keep.banner.runningBody')}
          actions={<Link to="/record/keep" className={primary}>{t('keep.banner.seeQueue')}</Link>} />
      ) : view.lost.length > 0 ? (
        <Box tone="grave" icon={<AlertTriangle className="h-4 w-4 text-grave" aria-hidden />}
          title={t('keep.late.title', { count: view.lost.length, patch: patch ?? '—' })} body={t('keep.late.body')}
          actions={<Link to="/record/keep?view=late" className={secondary}>{t('keep.banner.seeLate')}</Link>} />
      ) : offer ? (
        <Box tone="brand" icon={<span className="block h-3.5 w-3.5 rounded-full bg-brand" aria-hidden />}
          title={view.updating
            ? t('keep.banner.updating', { next: nextPatch(patch) ?? '—', count: toKeep.length, patch: patch ?? '—' })
            : t('keep.banner.ending', { count: toKeep.length, patch: patch ?? '—' })}
          body={t('keep.banner.body', { next: nextPatch(patch) ?? '—' })}
          actions={(
            <>
              <Link to="/record/keep?view=choose" className={primary}>{t('keep.banner.choose')}</Link>
              <button type="button" onClick={() => setLater(true)} className={secondary}>{t('keep.banner.later')}</button>
              {patch && <button type="button" onClick={() => { localStorage.setItem(SKIP_KEY(patch), '1'); setSkipped(true) }} className="text-[12px] text-ink underline underline-offset-2 hover:text-ink-hi">{t('keep.banner.skipPatch')}</button>}
            </>
          )} />
      ) : null}
      <div className="hidden overflow-hidden rounded-lg border border-rule bg-surface min-[1200px]:grid min-[1200px]:grid-cols-3" role="group" aria-label={t('keep.banner.bands')}>
        <Band head={t('keep.banner.current', { patch: patch ?? '—' })} value={t('keep.banner.replays', { count: toKeep.length })}
          foot={toKeep.length ? [totals.client.count && t('keep.source.countClient', { count: totals.client.count }), totals.external.count && t('keep.source.countExternal', { count: totals.external.count }), totals.team.count && t('keep.source.countTeam', { count: totals.team.count })].filter(Boolean).join(' · ') + ` · ${hours(toKeep.reduce((n, r) => n + r.durationSec, 0))}` : t('keep.banner.allKept')} />
        <Band head={t('keep.banner.keptHead', { patch: patch ?? '—' })} value={t('keep.banner.videos', { count: kept })} foot={t('keep.banner.keptFoot')} />
        <Band head={lostPatch ? t('keep.banner.lostHead', { patch: lostPatch }) : t('keep.banner.lostNone')} value={view.lost.length ? t('keep.banner.replays', { count: view.lost.length }) : '—'}
          foot={view.lost.length ? t('keep.banner.lostFoot') : t('keep.banner.rule')} tone={view.lost.length ? 'text-grave' : undefined} />
      </div>
    </div>
  )
}

const primary = 'inline-flex h-8 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90'
const secondary = 'inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60'

function Box({ tone, icon, title, body, actions }: { tone: 'brand' | 'grave'; icon: React.ReactNode; title: string; body: string; actions: React.ReactNode }) {
  return (
    <section className={cn('flex flex-col gap-3 rounded-lg border px-4 py-3 md:flex-row md:items-center', tone === 'brand' ? 'border-brand/70 bg-brand/5' : 'border-grave/60 bg-grave/5')} role="status">
      <span className="hidden shrink-0 md:block">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-ink-hi">{title}</p>
        <p className="mt-0.5 line-clamp-2 text-[12px] leading-5 text-ink">{body}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
    </section>
  )
}

function Band({ head, value, foot, tone }: { head: string; value: string; foot: string; tone?: string }) {
  return (
    <div className="min-w-0 border-b border-rule px-3.5 py-2 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
      <p className="truncate text-[12px] text-ink-low">{head}</p>
      <p className={cn('font-condensed text-[22px] font-bold leading-7 text-ink-hi', tone)}>{value}</p>
      <p className="truncate text-[12px] text-ink-low">{foot}</p>
    </div>
  )
}
