/**
 * Lot 23 « Garder en vidéo » (maquettes v2/49-video-2-liste, -3-file, -4-fin, -5-trop-tard): the replays of the patch
 * that ends, played in the League client in real time and recorded, one at a time (Back: electron/main/replayKeep.ts).
 *  - Choix: the replays to keep by source, the ones already in video unchecked and greyed; how many, by source, the time
 *    it takes (real time), the disk space (≈, from the recording quality), the quality and the estimated end.
 *  - File: « Ne joue pas pendant l'enregistrement », the replay being kept (● REC, its minute counted here from when its
 *    recording started, an estimate), the run's rank, time left and end; the queue; « Annuler la file ».
 *  - Fin: kept, failed, time, space; every video attached to its game (History, team session, outside series) with
 *    ▶ Ouvrir; a failure first with its reason, Réessayer and Ignorer.
 *  - Trop tard: the replays of a patch already gone, greyed: they no longer play, their stats stay in Ascend.
 * No curve. Nothing shows while REPLAY_KEEP_ENABLED is off (src/lib/featureFlags.ts).
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Check, Loader2, Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nf } from '@/lib/format'
import { useToast } from '@/hooks/useToast'
import { useUserStore } from '@/store/useUserStore'
import { ChampIcon } from '@/components/analyst/shared'
import { championDisplayName } from '@/lib/championDisplay'
import { EmptyState } from '@/components/ui/data-state'
import type { ReplayKeepView } from '@/lib/replayKeep'
import { Panel, PageHeader } from '@/pages/External/externalUi'
import { KEEP_SOURCES, clock, diskGb, hours, nextPatch, patchOf, rowsOf, runOf, runSeconds, screenOf, totalsBySource, type KeepRow, type KeepScreen, type KeepSource } from './keepView'
import { keepApi, useKeepLabels, useReplayKeep } from './useReplayKeep'

const SOURCE_TONE: Record<KeepSource, string> = { client: 'border-side/60 text-side', external: 'border-brand/60 text-brand', team: 'border-win/60 text-win' }

export function KeepPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { on, view, failed, reload } = useReplayKeep()
  const labels = useKeepLabels(view)
  const asked = (params.get('view') as KeepScreen | null) ?? null
  const screen = screenOf(view, asked)
  const back = <button type="button" onClick={() => navigate('/record')} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">‹ {t('keep.back')}</button>
  // Off / unreadable: the page keeps its title and a way out (audit v2, 07/12), not a lone card.
  if (!on || failed) {
    return (
      <div className="flex h-full w-full flex-col gap-3 py-3" data-testid="keep-page" data-screen={!on ? 'off' : 'failed'}>
        <PageHeader title={t('keep.title')}>{back}</PageHeader>
        <div className="flex min-h-0 flex-1 items-center justify-center pb-10">
        {!on
          ? <EmptyState art="empty-moments" className="w-full max-w-xl" title={t('keep.offTitle')} description={t('keep.off')} />
          : <EmptyState art="empty-moments" title={t('keep.failedTitle')} description={t('keep.failed')} className="w-full max-w-xl" action={{ label: t('keep.retry'), onClick: () => { void reload() } }} />}
        </div>
      </div>
    )
  }
  if (!view) return <Loader2 className="m-4 h-5 w-5 animate-spin text-brand" />
  const patch = view.clientPatch

  return (
    <div className="flex w-full flex-col gap-3 py-3 lg:h-full" data-testid="keep-page" data-screen={screen}>
      {screen === 'choose' && <Choose view={view} labels={labels} back={back} onStarted={() => { void reload() }} />}
      {screen === 'queue' && <Queue view={view} labels={labels} />}
      {screen === 'done' && <Done view={view} labels={labels} back={back} onChanged={() => { void reload() }} />}
      {screen === 'late' && <Late view={view} labels={labels} back={back} />}
      {screen === 'nothing' && (
        <>
          <PageHeader title={t('keep.title')} subtitle={patch ? t('keep.patch', { patch }) : undefined}>{back}</PageHeader>
          <EmptyState art="empty-moments" title={t('keep.nothingTitle')} description={t('keep.nothing')} />
        </>
      )}
    </div>
  )
}

/* ── Choix ── */

function Choose({ view, labels, back, onStarted }: { view: ReplayKeepView; labels: ReturnType<typeof useKeepLabels>; back: React.ReactNode; onStarted: () => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const user = useUserStore((s) => s.user)
  const rows = useMemo(() => rowsOf(view.ending, labels), [view.ending, labels])
  const [source, setSource] = useState<KeepSource | 'all'>('all')
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState(false)
  const keepable = rows.filter((r) => !r.recorded)
  const chosen = picked ?? new Set(keepable.map((r) => r.key))
  const shown = rows.filter((r) => source === 'all' || r.kind === source)
  const sel = keepable.filter((r) => chosen.has(r.key))
  const totals = totalsBySource(sel)
  const seconds = runSeconds(sel)
  const end = new Date(Date.now() + seconds * 1000)
  const quality = user?.recordQuality ?? '1080p'
  const toggle = (key: string) => { const n = new Set(chosen); if (n.has(key)) n.delete(key); else n.add(key); setPicked(n) }
  const allOn = keepable.length > 0 && sel.length === keepable.length
  const start = async () => {
    const enqueue = keepApi().replayKeepEnqueue
    if (!enqueue || sel.length === 0) return
    setBusy(true)
    try { const r = await enqueue(sel.map((x) => x.key)); toast({ title: t('keep.choose.started', { count: r.queued }) }); onStarted() } catch { toast({ title: t('keep.choose.startFailed'), variant: 'destructive' }) } finally { setBusy(false) }
  }
  const counts = totalsBySource(rows)

  return (
    <>
      <PageHeader title={t('keep.title')} subtitle={t('keep.choose.subtitle', { patch: view.clientPatch ?? '—', next: nextPatch(view.clientPatch) ?? '—' })}>{back}</PageHeader>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label={t('keep.choose.sources')} className="inline-flex h-8 items-center rounded-md border border-rule-strong p-0.5">
          {(['all', ...KEEP_SOURCES] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={source === s} onClick={() => setSource(s)}
              className={cn('h-full whitespace-nowrap rounded px-2.5 text-[13px] font-medium', source === s ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')}>
              {t(`keep.source.${s}`)} · {s === 'all' ? rows.length : counts[s].count}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-ink">
          {t('keep.choose.all')}
          <input type="checkbox" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(keepable.map((r) => r.key)))} className="h-4 w-4 accent-[var(--accent)]" />
        </label>
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <Panel title={t('keep.choose.listTitle', { patch: view.clientPatch ?? '—' })} meta={t('keep.choose.listMeta', { keep: keepable.length, done: rows.length - keepable.length })} testId="keep-list" className="min-h-[22rem] lg:min-h-0">
          <ul className="relative min-h-0 flex-1 overflow-y-auto pr-1">
            {shown.map((r) => (
              <li key={r.key} className={cn('flex min-h-[2.75rem] items-center gap-3 border-b border-rule/70 text-[13px]', r.recorded && 'opacity-50')}>
                <input type="checkbox" checked={!r.recorded && chosen.has(r.key)} disabled={r.recorded} onChange={() => toggle(r.key)} aria-label={t('keep.choose.pick', { name: titleOf(r, t) })} className="h-4 w-4 shrink-0 accent-[var(--accent)]" />
                <RowTitle r={r} />
                <SourcePill kind={r.kind} />
                <span className="hidden w-12 shrink-0 text-[12px] text-ink-low sm:inline">{r.label?.date ? new Date(r.label.date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : ''}</span>
                <span className="w-12 shrink-0 text-right tabular-nums text-ink">{clock(r.durationSec)}</span>
                <span className={cn('w-[6.5rem] shrink-0 text-right text-[12px]', r.recorded ? 'text-win' : 'text-ink-low')}>{r.recorded ? `✓ ${t('keep.choose.already')}` : t('keep.choose.toKeep')}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('keep.choose.recording')} testId="keep-summary" className="min-h-[22rem] lg:min-h-0">
          <dl className="flex min-h-0 flex-1 flex-col justify-evenly">
            <Line k={t('keep.choose.count')} v={String(sel.length)} strong />
            {KEEP_SOURCES.map((s) => <Line key={s} k={`· ${t(`keep.source.${s}`)}`} v={totals[s].count ? `${totals[s].count} · ${hours(totals[s].seconds)}` : '—'} />)}
            <Line k={t('keep.choose.time')} v={sel.length ? hours(seconds) : '—'} strong />
            <Line k={t('keep.choose.disk')} v={sel.length ? `≈ ${nf(diskGb(seconds, quality), 1)} Go` : '—'} />
            <Line k={t('keep.choose.quality')} v={`${t(`keep.quality.${quality}`, { defaultValue: quality })}${user?.recordFps ? ` · ${user.recordFps} i/s` : ''}`} />
            <Line k={t('keep.choose.end')} v={sel.length ? end.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) : '—'} strong />
          </dl>
          <p className="mt-2 shrink-0 text-[12px] leading-5 text-ink-low">{t('keep.choose.realTime')}</p>
          <label className="mt-1.5 flex shrink-0 items-center gap-2 text-[13px] text-ink-hi" title={t('keep.choose.pauseGamesHint')}>
            <input type="checkbox" checked readOnly disabled className="h-4 w-4 accent-[var(--accent)]" />{t('keep.choose.pauseGames')}
          </label>
          <button type="button" onClick={() => { void start() }} disabled={busy || sel.length === 0}
            className="mt-2.5 inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md bg-brand px-3 text-[14px] font-semibold text-brand-on hover:bg-brand/90 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <span className="h-2.5 w-2.5 rounded-full bg-brand-on" aria-hidden />}{t('keep.choose.start', { count: sel.length })}
          </button>
        </Panel>
      </div>
    </>
  )
}

/* ── File ── */

function Queue({ view, labels }: { view: ReplayKeepView; labels: ReturnType<typeof useKeepLabels> }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const run = runOf(view)
  const cur = run.running
  const curRow = cur?.candidate ? rowsOf([cur.candidate], labels)[0] : null
  // Back's position of the replay being recorded (game time; else the time since its recording started).
  const live = view.running && view.running.key === cur?.key ? view.running : null
  const now = useNow(!!live)
  const elapsed = live ? (live.gameTimeSec ?? Math.max(0, (now - live.startedAt) / 1000)) : 0
  const end = new Date(Date.now() + run.leftSec * 1000 - elapsed * 1000)
  const cancel = async () => { try { await keepApi().replayKeepCancel?.() } catch { toast({ title: t('keep.queue.cancelFailed'), variant: 'destructive' }) } }
  const pause = async (on: boolean) => { try { await keepApi().replayKeepSetPaused?.(on) } catch { toast({ title: t('keep.queue.pauseFailed'), variant: 'destructive' }) } }
  const dur = live?.durationSec ?? curRow?.durationSec ?? 0
  const pct = dur ? Math.min(100, (elapsed / dur) * 100) : 0
  return (
    <>
      <PageHeader title={t('keep.title')} subtitle={t('keep.queue.subtitle', { patch: view.clientPatch ?? '—', rank: run.rank, total: run.total })}>
        {keepApi().replayKeepSetPaused && (
          <button type="button" onClick={() => { void pause(!view.paused) }} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">
            {view.paused ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}{view.paused ? t('keep.queue.resume') : t('keep.queue.pause')}
          </button>
        )}
        <button type="button" onClick={() => { void cancel() }} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-fatale/60">{t('keep.queue.cancel')}</button>
      </PageHeader>
      <p className="shrink-0 rounded-lg border border-grave/70 bg-grave/10 px-3.5 py-2 text-[13px] text-ink" role="status"><b className="text-grave">{t('keep.queue.noPlay')}</b> {t('keep.queue.noPlayBody')}</p>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <Panel title={curRow ? titleOf(curRow, t) : t('keep.queue.waiting')} meta={curRow ? t(`keep.source.${curRow.kind}`) : undefined} testId="keep-current" className="min-h-[26rem] lg:min-h-0">
          <div className="relative min-h-[10rem] flex-1 overflow-hidden rounded-md border border-rule bg-ground">
            {curRow?.label?.champion && <img src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${curRow.label.champion}_0.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />}
            <span className={cn('absolute left-2.5 top-2.5 rounded px-1.5 py-0.5 text-[11px] font-bold', view.phase === 'recording' && !view.paused ? 'bg-fatale text-white' : 'bg-raised text-ink')}>
              {view.paused ? t('keep.queue.paused') : view.phase === 'recording' ? `● ${t('keep.queue.rec')}` : t(`keep.phase.${view.phase}`)}
            </span>
            <p className="absolute bottom-2 left-3 rounded bg-ground/80 px-1.5 text-[12px] text-ink">{view.phase === 'waiting-close' ? t('keep.phase.waiting-close') : t('keep.queue.preview')}</p>
          </div>
          <div className="mt-2.5 flex shrink-0 items-baseline gap-2">
            <span className="font-condensed text-[26px] font-bold tabular-nums text-ink-hi">{clock(elapsed)}</span>
            <span className="text-[12px] text-ink-low">{t('keep.queue.of', { total: clock(dur) })}</span>
            <span className="ml-auto text-[12px] text-ink-low">{dur ? t('keep.queue.left', { time: hours(Math.max(0, dur - elapsed)) }) : ''}</span>
          </div>
          <div className="mt-1 h-1.5 shrink-0 overflow-hidden rounded bg-rule" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t('keep.queue.progress')}>
            <div className="h-full bg-brand transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <dl className="mt-2.5 grid shrink-0 grid-cols-3 gap-3 text-[12px]">
            <div><dt className="text-ink-low">{t('keep.queue.rank')}</dt><dd className="text-[15px] font-semibold text-ink-hi">{t('keep.queue.rankValue', { rank: run.rank, total: run.total })}</dd></div>
            <div><dt className="text-ink-low">{t('keep.queue.total')}</dt><dd className="text-[15px] font-semibold text-ink-hi">{hours(Math.max(0, run.leftSec - elapsed))}</dd></div>
            <div><dt className="text-ink-low">{t('keep.queue.end')}</dt><dd className="text-[15px] font-semibold text-ink-hi">{t('keep.queue.around', { time: end.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }) })}</dd></div>
          </dl>
          {view.paused && <p className="mt-1 shrink-0 text-[12px] text-grave">{t('keep.queue.pausedHint')}</p>}
        </Panel>
        <Panel title={t('keep.queue.list')} meta={t('keep.queue.inOrder')} testId="keep-queue" className="min-h-[20rem] lg:min-h-0">
          <ol className="relative min-h-0 flex-1 overflow-y-auto pr-1">
            {run.items.map((q, i) => {
              const r = q.candidate ? rowsOf([q.candidate], labels)[0] : null
              return (
                <li key={q.key} className={cn('flex min-h-[2.75rem] items-center gap-2.5 border-b border-rule/70 text-[13px]', q.state === 'running' && 'border-l-2 border-l-brand bg-raised/60 pl-1')}>
                  <span className="w-5 shrink-0 text-right text-[12px] text-ink-low">{i + 1}</span>
                  {r ? <RowTitle r={r} /> : <span className="min-w-0 flex-1 truncate text-ink">{q.key}</span>}
                  {r && <span className="hidden min-[1200px]:inline"><SourcePill kind={r.kind} /></span>}
                  <StateLabel state={q.state} error={q.lastError} />
                </li>
              )
            })}
          </ol>
        </Panel>
      </div>
    </>
  )
}

/** The clock, every second while a replay records (the time since its start when the window stops giving its game time). */
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return undefined
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [on])
  return now
}

/* ── Fin ── */

function Done({ view, labels, back, onChanged }: { view: ReplayKeepView; labels: ReturnType<typeof useKeepLabels>; back: React.ReactNode; onChanged: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const user = useUserStore((s) => s.user)
  const run = runOf(view)
  const [ignored, setIgnored] = useState<Set<string>>(new Set())
  const failed = run.failed.filter((q) => !ignored.has(q.key))
  const keptSec = run.done.reduce((n, q) => n + (q.candidate?.durationSec ?? 0), 0)
  const retry = async (key: string) => { try { await keepApi().replayKeepRetry?.(key); onChanged() } catch { toast({ title: t('keep.done.retryFailed'), variant: 'destructive' }) } }
  const patch = run.items[0]?.candidate ? patchOf(run.items[0].candidate.gameVersion) : view.clientPatch
  return (
    <>
      <PageHeader title={t('keep.title')} subtitle={t('keep.done.subtitle', { patch: patch ?? '—' })}>
        {view.ending.some((c) => !c.recorded) && <Link to="/record/keep?view=choose" className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('keep.done.more')}</Link>}
        {back}
      </PageHeader>
      <div className="grid shrink-0 grid-cols-2 overflow-hidden rounded-lg border border-rule bg-surface lg:grid-cols-4" role="group" aria-label={t('keep.done.band')}>
        <Tile head={t('keep.done.kept')} value={t('keep.done.keptValue', { done: run.done.length, total: run.total })} foot={t('keep.done.attached')} />
        <Tile head={t('keep.done.failed')} value={String(run.failed.length)} foot={run.failed[0] ? `${titleOf(rowsOf([run.failed[0].candidate!], labels)[0], t)} : ${errorOf(run.failed[0].lastError, t)}` : '—'} tone={run.failed.length ? 'text-grave' : undefined} />
        <Tile head={t('keep.done.time')} value={hours(keptSec)} foot={t('keep.done.timeFoot')} />
        <Tile head={t('keep.done.space')} value={`≈ ${nf(diskGb(keptSec, user?.recordQuality), 1)} Go`} foot={t('keep.done.spaceFoot')} />
      </div>
      <RoflChoice view={view} patch={patch} />
      <Panel title={t('keep.done.list')} meta={t('keep.done.listMeta', { count: failed.length })} testId="keep-done" className="min-h-[20rem] flex-1 lg:min-h-0">
        <ul className="relative min-h-0 flex-1 overflow-y-auto pr-1">
          {failed.map((q) => {
            const r = q.candidate ? rowsOf([q.candidate], labels)[0] : null
            return (
              <li key={q.key} className="flex min-h-[2.75rem] items-center gap-3 border-b border-l-2 border-rule/70 border-l-grave bg-grave/5 pl-2 text-[13px]" data-failed>
                <AlertTriangle className="h-4 w-4 shrink-0 text-grave" aria-hidden />
                {r ? <RowTitle r={r} extra={errorOf(q.lastError, t)} /> : <span className="flex-1">{q.key}</span>}
                {r && <span className="hidden min-[1200px]:inline"><SourcePill kind={r.kind} /></span>}
                <button type="button" onClick={() => { void retry(q.key) }} className="inline-flex h-7 shrink-0 items-center rounded-md bg-brand px-2.5 text-[12px] font-semibold text-brand-on">{t('keep.done.retry')}</button>
                <button type="button" onClick={() => setIgnored((s) => new Set(s).add(q.key))} className="inline-flex h-7 shrink-0 items-center rounded-md border border-rule-strong px-2.5 text-[12px] text-ink">{t('keep.done.ignore')}</button>
              </li>
            )
          })}
          {run.done.map((q) => {
            const r = q.candidate ? rowsOf([q.candidate], labels)[0] : null
            return (
              <li key={q.key} className="flex min-h-[2.75rem] items-center gap-3 border-b border-rule/70 pl-2 text-[13px]">
                <Check className="h-4 w-4 shrink-0 text-ink-hi" aria-hidden />
                {r ? <RowTitle r={r} extra={r.label?.href ? t(`keep.done.attachedTo.${r.kind}`) : t('keep.done.attachedRecord')} /> : <span className="flex-1">{q.key}</span>}
                {r && <span className="hidden min-[1200px]:inline"><SourcePill kind={r.kind} /></span>}
                {r?.label?.recordingId
                  ? <Link to={`/record/${encodeURIComponent(r.label.recordingId)}`} className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-brand/70 px-2.5 text-[12px] font-semibold text-brand hover:bg-brand/10"><Play className="h-3 w-3 fill-current" aria-hidden />{t('keep.done.open')}</Link>
                  : r?.label?.href ? <Link to={r.label.href} className="inline-flex h-7 shrink-0 items-center rounded-md border border-rule-strong px-2.5 text-[12px] text-ink hover:text-ink-hi">{t('keep.done.openGame')}</Link> : null}
              </li>
            )
          })}
        </ul>
      </Panel>
    </>
  )
}

/** « Les .rofl du 16.23 » : stay in their folder, or go to the Recycle Bin (only those already kept as videos). */
function RoflChoice({ view, patch }: { view: ReplayKeepView; patch: string | null }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [state, setState] = useState<'keep' | 'confirm' | 'busy' | 'trashed'>('keep')
  const trashable = view.trashable.filter((c) => !patch || patchOf(c.gameVersion) === patch)
  const trash = async () => {
    if (!patch || !keepApi().replayKeepTrash) return
    setState('busy')
    try { const r = await keepApi().replayKeepTrash!(patch); toast({ title: t('keep.done.trashed', { count: r.trashed }) }); setState('trashed') } catch { toast({ title: t('keep.done.trashFailed'), variant: 'destructive' }); setState('keep') }
  }
  const seg = (on: boolean) => cn('h-full rounded px-3 text-[13px] font-medium', on ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3" data-testid="keep-rofl">
      <p className="min-w-0 flex-1 text-[12px] text-ink-low">{t('keep.done.rofl', { patch: patch ?? '—' })}</p>
      {keepApi().replayKeepTrash && trashable.length > 0 && state !== 'trashed' && (
        state === 'confirm' || state === 'busy' ? (
          <span className="flex items-center gap-2 text-[13px]">
            <span className="text-ink">{t('keep.done.trashConfirm', { count: trashable.length })}</span>
            <button type="button" disabled={state === 'busy'} onClick={() => { void trash() }} className="inline-flex h-8 items-center rounded-md border border-fatale/60 px-3 text-fatale hover:bg-fatale/10">{t('keep.done.trashYes')}</button>
            <button type="button" onClick={() => setState('keep')} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-ink-hi">{t('common.cancel')}</button>
          </span>
        ) : (
          <div role="radiogroup" aria-label={t('keep.done.roflLabel', { patch: patch ?? '—' })} className="inline-flex h-8 items-center rounded-md border border-rule-strong p-0.5">
            <button type="button" role="radio" aria-checked className={seg(true)}>{t('keep.done.roflKeep')}</button>
            <button type="button" role="radio" aria-checked={false} onClick={() => setState('confirm')} className={seg(false)}>{t('keep.done.roflTrash', { count: trashable.length })}</button>
          </div>
        )
      )}
      {state === 'trashed' && <span className="text-[12px] text-ink-low">{t('keep.done.roflTrashed')}</span>}
    </div>
  )
}

/* ── Trop tard ── */

function Late({ view, labels, back }: { view: ReplayKeepView; labels: ReturnType<typeof useKeepLabels>; back: React.ReactNode }) {
  const { t } = useTranslation()
  const rows = rowsOf(view.lost, labels)
  const patch = view.lost[0] ? patchOf(view.lost[0].gameVersion) : '—'
  return (
    <>
      <PageHeader title={t('keep.title')} subtitle={t('keep.late.subtitle', { patch })}>{back}</PageHeader>
      <section className="flex shrink-0 items-start gap-3 rounded-lg border border-grave/60 bg-grave/5 px-4 py-3" role="status" data-testid="keep-late-banner">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-grave" aria-hidden />
        <div>
          <p className="text-[15px] font-semibold text-ink-hi">{t('keep.late.title', { count: rows.length, patch: view.clientPatch ?? '—' })}</p>
          <p className="mt-0.5 text-[13px] leading-5 text-ink">{t('keep.late.body')}</p>
        </div>
      </section>
      <Panel title={t('keep.late.list', { patch })} meta={t('keep.late.listMeta', { count: rows.length })} testId="keep-late" className="min-h-[20rem] flex-1 lg:min-h-0">
        <ul className="relative min-h-0 flex-1 overflow-y-auto pr-1">
          {rows.map((r) => (
            <li key={r.key} className="flex min-h-[2.75rem] items-center gap-3 border-b border-rule/70 text-[13px] opacity-55">
              <RowTitle r={r} />
              <SourcePill kind={r.kind} />
              <span className="w-12 shrink-0 text-right tabular-nums text-ink">{clock(r.durationSec)}</span>
              <span className="w-[11rem] shrink-0 text-right text-[12px] text-ink-low">{t('keep.late.row')}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}

/* ── Pieces ── */

function titleOf(r: KeepRow, t: (k: string, o?: Record<string, unknown>) => string): string {
  return r.label?.title ?? (r.label?.champion ? t('keep.row.game', { champion: championDisplayName(r.label.champion) }) : r.fileName)
}

function RowTitle({ r, extra }: { r: KeepRow; extra?: string }) {
  const { t } = useTranslation()
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      {r.label?.champion ? <ChampIcon championKey={r.label.champion} size={22} /> : <span className="h-[22px] w-[22px] shrink-0 rounded bg-raised" />}
      <span className="min-w-0 truncate"><b className="font-semibold text-ink-hi">{titleOf(r, t)}</b>{r.label?.title && r.label?.champion ? <span className="text-ink-low"> · {championDisplayName(r.label.champion)}</span> : null}{extra ? <span className="text-[12px] text-ink-low"> · {extra}</span> : null}</span>
    </span>
  )
}

function SourcePill({ kind }: { kind: KeepSource }) {
  const { t } = useTranslation()
  return <span className={cn('shrink-0 whitespace-nowrap rounded-full border px-2 py-px text-[12px]', SOURCE_TONE[kind])}>{t(`keep.source.${kind}`)}</span>
}

function StateLabel({ state, error }: { state: ReplayKeepView['queue'][number]['state']; error: string | null }) {
  const { t } = useTranslation()
  if (state === 'done') return <span className="w-24 shrink-0 text-right text-[12px] font-semibold text-win">✓ {t('keep.state.done')}</span>
  if (state === 'running') return <span className="w-24 shrink-0 text-right text-[12px] font-semibold text-brand">● {t('keep.state.running')}</span>
  if (state === 'failed') return <span className="w-24 shrink-0 truncate text-right text-[12px] font-semibold text-grave" title={errorOf(error, t)}>{t('keep.state.failed')}</span>
  return <span className="w-24 shrink-0 text-right text-[12px] text-ink-low">{t(`keep.state.${state}`)}</span>
}

function errorOf(code: string | null, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (!code) return t('keep.error.unknown')
  return t(`keep.error.${code}`, { defaultValue: t(`team.collective.imports.replay.why.${code}`, { defaultValue: t('keep.error.unknown') }) })
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="flex min-h-8 items-center justify-between gap-3 border-b border-rule/70 text-[13px]"><dt className="text-ink-low">{k}</dt><dd className={cn('tabular-nums', strong ? 'font-semibold text-ink-hi' : 'text-ink')}>{v}</dd></div>
}

function Tile({ head, value, foot, tone }: { head: string; value: string; foot: string; tone?: string }) {
  return (
    <div className="min-w-0 border-b border-r border-rule px-3.5 py-2 lg:border-b-0 [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0">
      <p className="truncate text-[12px] text-ink-low">{head}</p>
      <p className={cn('font-condensed text-[24px] font-bold leading-7 text-ink-hi', tone)}>{value}</p>
      <p className="truncate text-[12px] text-ink-low">{foot}</p>
    </div>
  )
}
