/**
 * Lot 21 « Export PDF » of a series (maquette v2/47-scouting-6-pdf): the A4 page 1 large (header, games, objectives us /
 * them with the Riot icons in dark grey, results, players of both teams, the followed one highlighted), page 2 small on
 * the right (each game's 10 players), the options — content (followed team, opponent, per game, champions) and colours
 * (« Thème, fond blanc » or « Noir et blanc ») — and « Enregistrer le PDF… » (externalExportPdf with those options: the
 * main process prints its own page, A4, printBackground). This preview reads the same sheet. No curve.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nf } from '@/lib/format'
import { useToast } from '@/hooks/useToast'
import { GameIcon } from '@/components/GameIcon'
import type { GameIconKind } from '@/lib/gameIconCore'
import type { ExternalPdfOptions } from '@/lib/externalRofl'
import type { SessionCollective } from '@/lib/teamCollectiveStatsCore'
import type { PlayerSessionStats } from '@/lib/playerSessionStatsCore'
import { Panel, PageHeader, extApi } from './externalUi'
import { useSeries } from './useExternal'
import { bandOf, clockOf, gameRows, seriesScore, sheetPlayers, teamTagOf, type GameRow } from './externalView'

interface Sheet { team: SessionCollective | null; players: PlayerSessionStats[]; opponent?: { team: SessionCollective | null; players: PlayerSessionStats[] } }

/** A4 at 96 dpi: the page is drawn at this size and scaled to the room it has. */
const A4 = { w: 794, h: 1123 }

export function ExternalPdf() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { seriesId = '' } = useParams<{ seriesId: string }>()
  const { view } = useSeries(seriesId)
  const [opts, setOpts] = useState<ExternalPdfOptions>({ followed: true, opponent: true, perGame: true, champions: true, colors: 'theme' })
  const [saving, setSaving] = useState(false)
  const rows = useMemo(() => (view ? gameRows(view) : []), [view])
  if (!view) return <Loader2 className="m-4 h-5 w-5 animate-spin text-brand" />
  const sheet = view.sheet as Sheet
  const back = () => navigate(`/external/${encodeURIComponent(seriesId)}`)
  const save = async () => {
    const call = extApi().externalExportPdf
    if (!call) return
    setSaving(true)
    const r = await call(seriesId, opts).catch(() => 'failed' as const)
    setSaving(false)
    if (r === 'ok') toast({ title: t('external.exported.pdf') })
    else if (r !== 'canceled') toast({ title: t('external.exportFailed'), variant: 'destructive' })
  }
  const date = new Date(view.createdAt ?? Date.now()).toLocaleDateString(i18n.language)
  const toggle = (k: keyof Omit<ExternalPdfOptions, 'colors'>) => setOpts((o) => ({ ...o, [k]: !o[k] }))
  const us = rows.map((r) => teamTagOf(r.ours)).find(Boolean) ?? t('external.followed')
  const them = rows.map((r) => teamTagOf(r.theirs)).find(Boolean) ?? t('external.opponent')

  return (
    <div className="flex w-full max-w-[1600px] flex-col gap-3 py-3 lg:h-full" data-testid="external-pdf">
      <PageHeader title={t('external.pdf.title')} subtitle={t('external.pdf.subtitle', { name: view.name })}>
        <button type="button" onClick={back} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">‹ {t('external.pdf.back')}</button>
      </PageHeader>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(18rem,1fr)]">
        <Scaled className="min-h-[30rem] lg:min-h-0" testId="pdf-page1">
          <Page1 name={view.name} date={date} rows={rows} sheet={sheet} opts={opts} us={us} them={them} />
        </Scaled>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          {opts.perGame && (
            <Panel title={t('external.pdf.page2')} meta={t('external.pdf.page2Meta')} className="min-h-[14rem] lg:min-h-0 lg:flex-1" testId="pdf-page2">
              <Scaled className="min-h-0 flex-1"><Page2 name={view.name} rows={rows} opts={opts} /></Scaled>
            </Panel>
          )}
          <Panel title={t('external.pdf.content')} className="shrink-0" testId="pdf-options">
            <ul className="space-y-1">
              {([['followed', t('external.pdf.followed', { name: us })], ['opponent', t('external.pdf.opponent', { name: them })], ['perGame', t('external.pdf.perGame')], ['champions', t('external.pdf.champions')]] as const).map(([k, label]) => (
                <li key={k}><label className="flex h-7 cursor-pointer items-center gap-2.5 text-[14px] text-ink-hi"><input type="checkbox" checked={opts[k]} onChange={() => toggle(k)} className="h-4 w-4 accent-[var(--accent)]" />{label}</label></li>
              ))}
            </ul>
            <p className="mt-2.5 text-[12px] font-semibold text-brand">{t('external.pdf.colors')}</p>
            <div role="radiogroup" aria-label={t('external.pdf.colors')} className="mt-1 inline-flex h-8 items-center self-start rounded-md border border-rule-strong p-0.5">
              {(['theme', 'mono'] as const).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={opts.colors === c} onClick={() => setOpts((o) => ({ ...o, colors: c }))}
                  className={cn('h-full rounded px-3 text-[13px] font-medium', opts.colors === c ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')}>{t(`external.pdf.color.${c}`)}</button>
              ))}
            </div>
            <p className="mt-2 text-[12px] leading-5 text-ink-low">{t(`external.pdf.colorHint.${opts.colors}`)}</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" onClick={() => { void save() }} disabled={saving || (!opts.followed && !opts.opponent && !opts.perGame)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90 disabled:opacity-50">
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}{t('external.pdf.save')}
              </button>
              <button type="button" onClick={back} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('common.cancel')}</button>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

/** The A4 page drawn at its size and scaled to fit the box (width and height). */
function Scaled({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return undefined
    const fit = () => setScale(Math.max(0.1, Math.min(box.clientWidth / A4.w, box.clientHeight / A4.h)))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} data-testid={testId} className={cn('relative flex min-w-0 items-start justify-center overflow-hidden', className)}>
      <div style={{ width: A4.w * scale, height: A4.h * scale }} className="shrink-0">
        <div style={{ width: A4.w, height: A4.h, transform: `scale(${scale})`, transformOrigin: 'top left' }} className="overflow-hidden bg-white text-[#1d1d1f] shadow-2xl">{children}</div>
      </div>
    </div>
  )
}

/** Print colours: the darkened gold of the printed page, the sides darkened; or black and white. */
function ink(opts: ExternalPdfOptions) {
  const mono = opts.colors === 'mono'
  return {
    // The gold the main process prints (Back, externalSheetHtml: #8a5f14), so the preview is the page.
    gold: mono ? '#111' : '#8a5f14',
    rule: mono ? '#999' : '#d9c7a0',
    soft: mono ? '#efefef' : '#f6efe0',
    blue: mono ? '#111' : '#1f5fa8', red: mono ? '#111' : '#b3261e', win: mono ? '#111' : '#1e7a3c',
  }
}

function H({ children, c }: { children: ReactNode; c: ReturnType<typeof ink> }) {
  return <h3 style={{ color: c.gold, borderBottom: `2px solid ${c.rule}` }} className="mb-2 mt-5 pb-1 font-condensed text-[15px] font-bold uppercase tracking-wide">{children}</h3>
}

function Page1({ name, date, rows, sheet, opts, us, them }: { name: string; date: string; rows: GameRow[]; sheet: Sheet; opts: ExternalPdfOptions; us: string; them: string }) {
  const { t } = useTranslation()
  const c = ink(opts)
  const score = seriesScore(rows)
  const band = bandOf(rows, sheet.team)
  const objectives: Array<[GameIconKind, string, string, string]> = [
    ['kills', t('external.band.kills'), String(band.ours.kills), String(band.theirs.kills)],
    ['gold', t('external.band.goldPerMin'), nf(Math.round(band.ours.goldPerMin)), nf(Math.round(band.theirs.goldPerMin))],
    ['dragon', t('external.band.dragons'), String(band.ours.dragons ?? '—'), String(band.theirs.dragons ?? '—')],
    ['baron', t('external.band.barons'), String(band.ours.barons ?? '—'), String(band.theirs.barons ?? '—')],
    ['tower', t('external.band.towers'), String(band.ours.towers ?? '—'), String(band.theirs.towers ?? '—')],
    ['inhibitor', t('external.band.inhibitors'), String(band.ours.inhibitors), String(band.theirs.inhibitors)],
  ]
  const res = sheet.team
  return (
    <div className="flex h-full flex-col px-[48px] py-[44px] text-[12px]">
      <header className="flex items-end justify-between" style={{ borderBottom: `3px solid ${c.gold}` }}>
        <div className="pb-2">
          <p style={{ color: c.gold }} className="text-[10px] font-semibold uppercase tracking-widest">{t('external.pdf.kicker')}</p>
          <h2 className="font-condensed text-[30px] font-bold uppercase leading-8">{name}</h2>
          <p className="text-[11px] text-[#555]">{t('external.pdf.meta', { n: rows.length, patch: rows[0]?.patch ?? '—', date })}</p>
        </div>
        <div className="pb-2 text-right">
          <p className="font-condensed text-[30px] font-bold leading-8"><span style={{ color: c.gold }}>{us}</span> {score.wins} – {score.losses} {them}</p>
          <p className="text-[11px] text-[#555]">{t('external.pdf.followedVs', { us, them })}</p>
        </div>
      </header>
      <H c={c}>{t('external.parts')}</H>
      <table className="w-full">
        <thead><tr className="text-left text-[10px] text-[#666]"><th>{t('external.preview.game')}</th><th>{t('external.preview.side', { name: us })}</th><th>{t('external.preview.result')}</th><th className="text-right">{t('external.preview.duration')}</th><th className="text-right">{t('external.band.kills')}</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ borderTop: `1px solid ${c.rule}` }} className="h-6">
              <td className="font-bold">G{r.index}</td>
              <td style={{ color: r.side === 100 ? c.blue : c.red }}>{r.side ? t(`external.side.${r.side}`) : '—'}</td>
              <td style={{ color: r.win ? c.win : c.red }}>{r.win == null ? '—' : r.win ? t('external.pdf.win') : t('external.pdf.loss')}</td>
              <td className="text-right tabular-nums">{clockOf(r.durationSec)}</td>
              <td className="text-right tabular-nums">{r.ours.reduce((n, p) => n + (p.stats.kills ?? 0), 0)} – {r.theirs.reduce((n, p) => n + (p.stats.kills ?? 0), 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-8">
        <div>
          <H c={c}>{t('external.pdf.objectives')}</H>
          <table className="w-full">
            <thead><tr className="text-[10px] text-[#666]"><th /><th className="text-right">{us}</th><th className="text-right">{them}</th></tr></thead>
            <tbody>{objectives.map(([icon, label, a, b]) => (
              <tr key={label} style={{ borderTop: `1px solid ${c.rule}` }} className="h-6">
                <td><span className="inline-flex items-center gap-1.5 [&_img]:grayscale [&_img]:brightness-50"><GameIcon kind={icon} size={13} label="" />{label}</span></td>
                <td className="text-right font-bold tabular-nums">{a}</td><td className="text-right tabular-nums text-[#555]">{b}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div>
          <H c={c}>{t('external.pdf.results', { name: us })}</H>
          {res ? (
            <table className="w-full"><tbody>
              {([[t('external.side.long100'), res.bySide.blue], [t('external.side.long200'), res.bySide.red], [t('external.results.short'), res.byDuration.short], [t('external.results.medium'), res.byDuration.medium], [t('external.results.long'), res.byDuration.long]] as const).map(([label, w]) => (
                <tr key={label} style={{ borderTop: `1px solid ${c.rule}` }} className="h-6"><td>{label}</td><td className="text-right font-bold tabular-nums">{w.games ? `${w.wins} – ${w.games - w.wins}` : '—'}</td></tr>
              ))}
            </tbody></table>
          ) : <p>—</p>}
        </div>
      </div>
      {opts.followed && <PlayersTable title={t('external.pdf.playersOf', { name: us })} players={sheetPlayers(sheet.players)} c={c} champions={opts.champions} highlight />}
      {opts.opponent && sheet.opponent && <PlayersTable title={t('external.pdf.playersOf', { name: them })} players={sheetPlayers(sheet.opponent.players)} c={c} champions={opts.champions} />}
      <footer style={{ borderTop: `1px solid ${c.rule}` }} className="mt-auto flex justify-between pt-2 text-[9px] text-[#777]"><span>{t('external.pdf.footer')}</span><span>{t('external.pdf.pageOf', { n: 1, total: opts.perGame ? 2 : 1 })}</span></footer>
    </div>
  )
}

function PlayersTable({ title, players, c, champions, highlight }: { title: string; players: PlayerSessionStats[]; c: ReturnType<typeof ink>; champions: boolean; highlight?: boolean }) {
  const { t } = useTranslation()
  return (
    <>
      <H c={c}>{title}</H>
      <table className="w-full">
        <thead><tr className="text-[10px] text-[#666]"><th className="text-left">{t('external.tile.player')}</th>{champions && <th className="text-left">{t('external.pdf.champs')}</th>}{['KDA', 'CS/min', t('external.tile.gold'), t('external.tile.dmg'), t('external.tile.vision'), '%Dmg', 'KP'].map((h) => <th key={h} className="text-right">{h}</th>)}</tr></thead>
        <tbody>
          {players.map((p) => {
            const a = p.total.base.averages
            const s = p.total.base.shares
            return (
              <tr key={p.memberId} style={{ borderTop: `1px solid ${c.rule}`, background: highlight ? c.soft : undefined }} className="h-6">
                <td className="font-bold">{p.displayName} <span className="font-normal text-[#666]">{p.role}</span></td>
                {champions && <td className="max-w-[9rem] truncate text-[10px] text-[#444]">{p.total.base.byChampion.map((x) => x.championKey).join(', ')}</td>}
                {[nf(a.kda, 1), nf(a.csPerMin, 1), nf(Math.round(a.goldPerMin)), nf(Math.round(a.damagePerMin)), nf(a.visionScore, 1), `${Math.round(s.damagePct)} %`, `${Math.round(s.kpPct)} %`].map((v, i) => <td key={i} className="text-right tabular-nums">{v}</td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}

function Page2({ name, rows, opts }: { name: string; rows: GameRow[]; opts: ExternalPdfOptions }) {
  const { t } = useTranslation()
  const c = ink(opts)
  return (
    <div className="flex h-full flex-col px-[48px] py-[44px] text-[11px]">
      <header style={{ borderBottom: `3px solid ${c.gold}` }} className="flex items-end justify-between pb-2"><h2 className="font-condensed text-[22px] font-bold uppercase">{t('external.pdf.perGameTitle')}</h2><span className="text-[10px] text-[#666]">{name}</span></header>
      {rows.map((r) => (
        <section key={r.id}>
          <H c={c}>G{r.index} · {r.win == null ? '—' : r.win ? t('external.pdf.win') : t('external.pdf.loss')} · {r.side ? t(`external.side.long${r.side}`) : '—'} · {clockOf(r.durationSec)}</H>
          <table className="w-full">
            <tbody>
              {[...r.ours, ...r.theirs].map((p, i) => (
                <tr key={`${p.riotIdGameName}-${i}`} style={{ borderTop: `1px solid ${c.rule}`, background: i < r.ours.length ? c.soft : undefined }} className="h-5">
                  <td className="font-semibold">{p.riotIdGameName ?? '—'}</td>{opts.champions && <td>{p.championName}</td>}
                  <td className="text-right tabular-nums">{p.stats.kills ?? 0}/{p.stats.deaths ?? 0}/{p.stats.assists ?? 0}</td>
                  <td className="text-right tabular-nums">{(p.stats.totalMinionsKilled ?? 0) + (p.stats.neutralMinionsKilled ?? 0)}</td>
                  <td className="text-right tabular-nums">{nf(Math.round((p.stats.goldEarned ?? 0) / 100) / 10, 1)}k</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <footer style={{ borderTop: `1px solid ${c.rule}` }} className="mt-auto flex justify-between pt-2 text-[9px] text-[#777]"><span>{t('external.pdf.footer')}</span><span>{t('external.pdf.pageOf', { n: 2, total: 2 })}</span></footer>
    </div>
  )
}
