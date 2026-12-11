import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, ExternalLink, Loader2, Swords } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
import {
  DRAFT_TIMER_MAX, DRAFT_TIMER_MIN, defaultLaunchOptions, draftLinksKey, draftShortLink, launchErrorCode, launchOptionsProblem,
  type DraftFearless, type DraftFormat, type DraftLaunchOptions, type DraftLaunchResult,
} from '@/lib/draftLaunchCore'
import type { BoFormat } from '@/lib/matchEvent'

const ROOM_ORIGIN = 'https://app.asc3nd.app'
const FORMATS: DraftFormat[] = ['bo1', 'bo3', 'bo5', 'libre']
const FEARLESS: DraftFearless[] = ['complet', 'souple', 'aucun']

function Chips<T extends string>({ label, value, options, onChange, render }: { label: string; value: T; options: T[]; onChange: (v: T) => void; render: (v: T) => string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)}
          className={cn('h-8 rounded-md border px-3 text-xs font-semibold transition-colors',
            value === o ? 'border-hextech-gold bg-hextech-gold/15 text-hextech-gold' : 'border-hextech-border-dim text-hextech-text hover:border-hextech-text-dim')}>
          {render(o)}
        </button>
      ))}
    </div>
  )
}

function LinkRow({ label, hint, url }: { label: string; hint: string; url: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => { /* the field stays selectable */ })
  }
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-hextech-text-bright">{label}</span>
        <span className="text-[11px] text-hextech-text-dim">{hint}</span>
      </div>
      <div className="flex gap-1.5">
        <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label={label} className="h-8 text-xs" />
        <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={copy}>
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copied ? t('draftLaunch.copied') : t('draftLaunch.copy')}
        </Button>
      </div>
    </div>
  )
}

/**
 * Drafter lot 4: the « Lancer la draft » panel of a Scrim / Officiel event (spec 3, steps 1 and 2): the options prefilled
 * from the event, then the two links to send. The person who launches becomes the holder and opens the room.
 */
export function LaunchDraftDialog({ open, onOpenChange, eventId, boFormat, opponentName }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  eventId: string
  boFormat: BoFormat | null
  opponentName: string | null
}) {
  const { t } = useTranslation()
  const { champions } = useAllChampions()
  const version = useDdragonVersion()
  const [opts, setOpts] = useState<DraftLaunchOptions>(() => defaultLaunchOptions(boFormat, opponentName))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DraftLaunchResult | null>(null)
  const problem = useMemo(() => launchOptionsProblem(opts), [opts])
  const set = (p: Partial<DraftLaunchOptions>) => setOpts((o) => ({ ...o, ...p }))
  const ready = champions.length >= 150 && !problem && !busy

  const launch = async () => {
    if (!window.api.draftLaunch) { setError('UNREACHABLE'); return }
    setBusy(true)
    setError(null)
    try {
      const r = await window.api.draftLaunch({
        eventId, options: opts.format === 'libre' ? opts : { ...opts, games: undefined },
        champions: champions.map((c) => c.key), ddragonVersion: version.split('.').slice(0, 3).join('.'),
      })
      try { sessionStorage.setItem(draftLinksKey(r.id), JSON.stringify({ adverse: r.adverseToken, spectator: r.spectatorToken })) } catch { /* private mode */ }
      setResult(r)
    } catch (err) {
      setError(launchErrorCode(err))
    } finally {
      setBusy(false)
    }
  }

  const openRoom = () => {
    if (!result) return
    // The web app opens the room on its own origin; the desktop opens the public address.
    const onWeb = !window.api.cloudOpenWeb
    window.open(onWeb ? `/draft/${result.id}` : `${ROOM_ORIGIN}/draft/${result.id}`, '_blank', 'noopener')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Swords className="h-4 w-4 text-hextech-gold" />{t('draftLaunch.title')}</DialogTitle>
          <DialogDescription>{result ? t('draftLaunch.doneHelp') : t('draftLaunch.help')}</DialogDescription>
        </DialogHeader>

        {!result ? (
          <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (ready) void launch() }}>
            <div className="space-y-1">
              <label htmlFor="dl-b" className="text-xs font-semibold text-hextech-text-bright">{t('draftLaunch.opponent')}</label>
              <Input id="dl-b" value={opts.teamBName} maxLength={40} onChange={(e) => set({ teamBName: e.target.value })} aria-invalid={problem === 'teamBName'} className="h-8 text-xs" />
              {problem === 'teamBName' && <p role="alert" className="text-[11px] text-hextech-red">{t('draftLaunch.nameRule')}</p>}
            </div>
            <div className="space-y-1">
              <span className="text-xs font-semibold text-hextech-text-bright">{t('draftLaunch.format')}</span>
              <Chips label={t('draftLaunch.format')} value={opts.format} options={FORMATS} onChange={(format) => set({ format, games: format === 'libre' ? opts.games ?? 3 : undefined })} render={(f) => (f === 'libre' ? t('draftLaunch.formatFree') : f.toUpperCase())} />
              {opts.format === 'libre' && (
                <div className="flex items-center gap-2 pt-1">
                  <label htmlFor="dl-g" className="text-xs text-hextech-text">{t('draftLaunch.games')}</label>
                  <Input id="dl-g" type="number" min={1} max={7} value={opts.games ?? 3} onChange={(e) => set({ games: Number(e.target.value) })} className="h-8 w-16 text-xs" />
                </div>
              )}
            </div>
            <div className="space-y-1">
              <span className="text-xs font-semibold text-hextech-text-bright">{t('draftLaunch.fearless')}</span>
              <Chips label={t('draftLaunch.fearless')} value={opts.fearless} options={FEARLESS} onChange={(fearless) => set({ fearless })} render={(f) => t(`draftLaunch.fearlessOpt.${f}`)} />
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1">
                <label htmlFor="dl-t" className="text-xs font-semibold text-hextech-text-bright">{t('draftLaunch.timer')}</label>
                <div className="flex items-center gap-2">
                  <Input id="dl-t" type="number" min={DRAFT_TIMER_MIN} max={DRAFT_TIMER_MAX} disabled={opts.timerSec === null} value={opts.timerSec ?? 30} onChange={(e) => set({ timerSec: Number(e.target.value) })} aria-invalid={problem === 'timerSec'} className="h-8 w-20 text-xs" />
                  <span className="text-xs text-hextech-text-dim">{t('draftLaunch.seconds')}</span>
                  <label className="flex items-center gap-1.5 text-xs text-hextech-text">
                    <Switch checked={opts.timerSec === null} onCheckedChange={(off) => set({ timerSec: off ? null : 30 })} aria-label={t('draftLaunch.noTimer')} />
                    {t('draftLaunch.noTimer')}
                  </label>
                </div>
                {problem === 'timerSec' && <p role="alert" className="text-[11px] text-hextech-red">{t('draftLaunch.timerRule', { min: DRAFT_TIMER_MIN, max: DRAFT_TIMER_MAX })}</p>}
              </div>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-hextech-text-bright">{t('draftLaunch.side')}</span>
                <Chips label={t('draftLaunch.side')} value={opts.sideAGame1} options={['blue', 'red'] as const as ('blue' | 'red')[]} onChange={(sideAGame1) => set({ sideAGame1 })} render={(s) => t(s === 'blue' ? 'draftLaunch.blue' : 'draftLaunch.red')} />
              </div>
            </div>
            <label className="flex items-start gap-2 rounded-md border border-hextech-border-dim p-2 text-xs text-hextech-text">
              <Switch checked={opts.penaltiesProposed} onCheckedChange={(penaltiesProposed) => set({ penaltiesProposed })} aria-label={t('draftLaunch.penalties')} />
              <span><b className="text-hextech-text-bright">{t('draftLaunch.penalties')}</b><br />{t('draftLaunch.penaltiesHelp')}</span>
            </label>
            {error && <p role="alert" className="rounded-md border border-hextech-red/40 bg-hextech-red/10 p-2 text-xs text-hextech-red">{t(`draftLaunch.errors.${error}`)}</p>}
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
              <Button type="submit" size="sm" disabled={!ready} className="gap-1.5">
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                {t('draftLaunch.launch')}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3 text-sm">
            <LinkRow label={t('draftLaunch.adverseLink')} hint={t('draftLaunch.adverseHint')} url={draftShortLink(result.id, result.adverseToken)} />
            <LinkRow label={t('draftLaunch.spectatorLink')} hint={t('draftLaunch.spectatorHint')} url={draftShortLink(result.id, result.spectatorToken)} />
            <p className="text-xs text-hextech-text-dim">{t('draftLaunch.onceOnly')}</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>{t('common.close')}</Button>
              <Button type="button" size="sm" className="gap-1.5" onClick={openRoom}><ExternalLink className="h-3.5 w-3.5" />{t('draftLaunch.openRoom')}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
