/**
 * 10/12/2026 · Team .rofl replays on the session sheet (DECISIONS 10/12 « Replays .rofl d'équipe »): one line with each
 * game's replay (playable, old patch, waiting for the responsible's download), « Lancer le replay » for the staff, the
 * automatic download switch, and, while the coach records the review, the recording bar (pause, stop). Desktop only:
 * on the web build the line is not shown.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import { Circle, Loader2, Monitor, Pause, Play, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import {
  defaultDisplay, elapsedLabel, launchMessageKey, recordedMs, replacesRecording, replayChipOf, reviewChoice,
  type ReplayChip, type ReviewDisplay, type SessionRofls,
} from '@/lib/teamRofl'

/** The review being recorded (kept outside the page: the coach may leave the sheet while recording). */
interface ReviewCapture {
  active: null | { reviewId: string; sessionId: string; gameIndex: number; startedAt: number; pauses: Array<{ from: number; to: number | null }> }
  start: (c: { reviewId: string; sessionId: string; gameIndex: number }) => void
  pause: () => void
  resume: () => void
  clear: () => void
}

export const useReviewCapture = create<ReviewCapture>((set) => ({
  active: null,
  start: (c) => set({ active: { ...c, startedAt: Date.now(), pauses: [] } }),
  pause: () => set((s) => (s.active ? { active: { ...s.active, pauses: [...s.active.pauses, { from: Date.now(), to: null }] } } : s)),
  resume: () => set((s) => (s.active ? { active: { ...s.active, pauses: s.active.pauses.map((p) => (p.to === null ? { ...p, to: Date.now() } : p)) } } : s)),
  clear: () => set({ active: null }),
}))

const SOUND_KEY = 'ascend.reviewPcSound'
const rememberedPcSound = (): boolean => { try { return localStorage.getItem(SOUND_KEY) === '1' } catch { return false } }
const rememberPcSound = (on: boolean) => { try { localStorage.setItem(SOUND_KEY, on ? '1' : '0') } catch { /* convenience only */ } }
const DISPLAY_KEY = 'ascend.reviewDisplay'
const rememberedDisplay = (): string | null => { try { return localStorage.getItem(DISPLAY_KEY) } catch { return null } }
const rememberDisplay = (id: string) => { try { localStorage.setItem(DISPLAY_KEY, id) } catch { /* convenience only */ } }

export function SessionReplays({ sessionId, games, canManage, endedAt }: {
  sessionId: string
  games: Array<{ gameId: string; index: number }>
  canManage: boolean
  /** The session's end: a game with no replay 3 days after it shows no « en attente » any more. */
  endedAt: string | null
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const supported = typeof window !== 'undefined' && typeof window.api?.teamRoflList === 'function'
  const [data, setData] = useState<SessionRofls | null>(null)
  const [prompt, setPrompt] = useState<{ gameId: string; index: number } | null>(null)
  // Cyber RF3: turning the automatic download on says first what leaves the PC and who sees it.
  const [confirmAuto, setConfirmAuto] = useState(false)
  const capture = useReviewCapture()

  const load = useCallback(async () => {
    if (!supported) return
    try { setData(await window.api.teamRoflList!(sessionId)) } catch { setData({ rofls: [], clientPatch: null, autoDownload: false }) }
  }, [sessionId, supported])
  useEffect(() => { void load() }, [load])

  if (!supported || !data) return null
  const now = Date.now()
  const chips = games.map((g) => ({ g, chip: replayChipOf(g.gameId, data.rofls, endedAt, now) })).filter((x): x is { g: typeof x.g; chip: ReplayChip } => x.chip !== null)
  if (chips.length === 0 && !canManage && !capture.active) return null

  const setAuto = async (on: boolean) => {
    try {
      const value = await window.api.teamRoflSetAuto!(on)
      setData((d) => (d ? { ...d, autoDownload: value } : d))
    } catch { toast({ title: t('teamRofl.autoFailed'), variant: 'destructive' }) }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-rule bg-surface px-3 py-1.5 text-[13px]" data-testid="session-replays">
      {/* The client's patch in the title's tooltip: the line stays on one row at 1024. */}
      <span className="font-semibold text-ink-hi" title={data.clientPatch ? t('teamRofl.clientPatch', { patch: data.clientPatch }) : undefined}>{t('teamRofl.title')}</span>
      {chips.length === 0 ? (
        <span className="text-ink-low">{t('teamRofl.none')}</span>
      ) : chips.map(({ g, chip }) => (
        <ReplayChipView key={g.gameId} index={g.index} chip={chip} canLaunch={canManage && !capture.active} onLaunch={() => setPrompt(g)} />
      ))}
      <span className="ml-auto flex items-center gap-3">
        {capture.active && capture.active.sessionId === sessionId && <RecordingBar onSaved={() => { void load() }} />}
        {/* While recording, the bar takes the switch's place (one row at 1024). */}
        {canManage && !capture.active && (
          <label className="flex items-center gap-2 text-[12px] text-ink" title={t('teamRofl.autoHint')}>
            <Switch checked={data.autoDownload} onCheckedChange={(v) => { if (v) setConfirmAuto(true); else void setAuto(false) }} aria-label={t('teamRofl.auto')} />
            {t('teamRofl.auto')}
          </label>
        )}
      </span>
      <ConfirmDialog open={confirmAuto} onOpenChange={setConfirmAuto} title={t('teamRofl.autoConfirm.title')} description={t('teamRofl.autoConfirm.body')}
        confirmLabel={t('teamRofl.autoConfirm.confirm')} destructive={false} onConfirm={() => { setConfirmAuto(false); void setAuto(true) }} />
      <ReviewLaunchDialog sessionId={sessionId} target={prompt} onClose={() => setPrompt(null)} />
    </div>
  )
}

function ReplayChipView({ index, chip, canLaunch, onLaunch }: { index: number; chip: ReplayChip; canLaunch: boolean; onLaunch: () => void }) {
  const { t } = useTranslation()
  if (chip.kind === 'waiting') {
    return <span className="inline-flex items-center gap-1 text-ink-low"><span className="font-semibold text-ink">G{index}</span>{t('teamRofl.waiting')}</span>
  }
  if (chip.kind === 'old-patch') {
    return (
      <span className="inline-flex items-center gap-1 text-ink-low" title={t('teamRofl.oldPatchHint', { patch: chip.patch })}>
        <span className="font-semibold text-ink">G{index}</span>
        <span className="rounded-full border border-rule px-1.5 text-[11px] tabular-nums line-through">{chip.patch}</span>
        {t('teamRofl.oldPatch')}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-semibold text-brand">G{index}</span>
      <span className="rounded-full border border-rule px-1.5 text-[11px] tabular-nums text-ink">{chip.patch}</span>
      {canLaunch && (
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2" onClick={onLaunch} aria-label={t('teamRofl.launchGame', { n: index })}>
          <Play className="h-3.5 w-3.5" aria-hidden />{t('teamRofl.launchButton')}
        </Button>
      )}
    </span>
  )
}

/** « Lancer le replay » → « Enregistrer ta review ? »: the display to film, then launch with or without recording. */
function ReviewLaunchDialog({ sessionId, target, onClose }: { sessionId: string; target: { gameId: string; index: number } | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const capture = useReviewCapture()
  const canRecord = typeof window.api?.startCapture === 'function' && typeof window.api?.reviewDisplays === 'function'
  const [displays, setDisplays] = useState<ReviewDisplay[]>([])
  const [displayId, setDisplayId] = useState<string | null>(null)
  const [replaces, setReplaces] = useState(false)
  const [pcSound, setPcSound] = useState(false)
  const [busy, setBusy] = useState<'record' | 'plain' | null>(null)

  useEffect(() => {
    if (!target) return
    setBusy(null)
    setPcSound(rememberedPcSound())
    if (canRecord) {
      void window.api.reviewDisplays!().then((list) => { setDisplays(list); setDisplayId(defaultDisplay(list, rememberedDisplay())) }).catch(() => setDisplays([]))
    }
    void window.api.teamSessionReviewGetForGame(target.gameId).then((r) => setReplaces(replacesRecording(r))).catch(() => setReplaces(false))
  }, [target, canRecord])

  const go = async (record: boolean) => {
    if (!target) return
    const choice = reviewChoice(record, displayId, canRecord, pcSound)
    setBusy(record ? 'record' : 'plain')
    try {
      const code = await window.api.teamRoflLaunch!(target.gameId)
      if (code !== 'ok') {
        toast({ title: t(launchMessageKey(code)), variant: 'destructive' })
        return
      }
      if (choice.record) {
        rememberDisplay(choice.displayId)
        rememberPcSound(choice.desktopAudio)
        const res = await window.api.startCapture({ displayId: choice.displayId, desktopAudio: choice.desktopAudio })
        if (!res.started) throw new Error('CAPTURE_START_FAILED')
        // The REC pill above the replay, on the filmed display, out of the capture (Cyber 10/12).
        void window.api.reviewIndicator?.(true, choice.displayId).catch(() => {})
        const existing = await window.api.teamSessionReviewGetForGame(target.gameId)
        const reviewId = existing?.id ?? await window.api.teamSessionReviewCreate(sessionId, target.gameId, 'per_game', 'recording')
        if (existing) await window.api.teamSessionReviewUpdate(existing.id, { status: 'recording' })
        // No toast: the recording bar on the line says it (a toast would cover the sheet).
        capture.start({ reviewId, sessionId, gameIndex: target.index })
      } else {
        toast({ title: t('teamRofl.launch.ok') })
      }
      onClose()
    } catch {
      toast({ title: t('teamRofl.recordFailed'), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('teamRofl.prompt.title', { n: target?.index ?? '' })}</DialogTitle>
          <DialogDescription>{t('teamRofl.prompt.question')}</DialogDescription>
        </DialogHeader>
        {canRecord ? (
          <div className="space-y-2">
            <p className="text-[13px] text-ink">{t('teamRofl.prompt.whole')}</p>
            {displays.length > 1 && (
              <div role="radiogroup" aria-label={t('teamRofl.prompt.display')} className="flex flex-wrap gap-1.5">
                {displays.map((d, i) => (
                  <button key={d.id} type="button" role="radio" aria-checked={displayId === d.id} onClick={() => setDisplayId(d.id)}
                    className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] transition-colors',
                      displayId === d.id ? 'border-brand text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')}>
                    <Monitor className="h-3.5 w-3.5" aria-hidden />
                    {t('teamRofl.prompt.screen', { n: i + 1 })}
                    <span className="tabular-nums text-ink-low">{d.width}×{d.height}</span>
                    {d.primary && <span className="text-ink-low">· {t('teamRofl.prompt.primary')}</span>}
                  </button>
                ))}
              </div>
            )}
            <div role="radiogroup" aria-label={t('teamRofl.prompt.sound')} className="flex flex-wrap gap-1.5">
              {([false, true] as const).map((on) => (
                <button key={String(on)} type="button" role="radio" aria-checked={pcSound === on} onClick={() => setPcSound(on)}
                  className={cn('rounded-full border px-3 py-1 text-[12.5px] transition-colors', pcSound === on ? 'border-brand text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')}>
                  {t(on ? 'teamRofl.prompt.micAndPc' : 'teamRofl.prompt.micOnly')}
                </button>
              ))}
            </div>
            {pcSound && <p className="text-[12px] text-ink-low">{t('teamRofl.prompt.pcSoundHint')}</p>}
            <p className="text-[12px] text-ink-low">{t('teamRofl.prompt.dnd')}</p>
            {replaces && <p className="text-[12px] text-ink-low">{t('teamRofl.prompt.replaces')}</p>}
          </div>
        ) : (
          <p className="text-[13px] text-ink-low">{t('teamRofl.prompt.desktopOnly')}</p>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => { void go(false) }} disabled={!!busy}>
            {busy === 'plain' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Play className="mr-1.5 h-4 w-4" />}{t('teamRofl.prompt.launchOnly')}
          </Button>
          {canRecord && (
            <Button onClick={() => { void go(true) }} disabled={!!busy || !displayId}>
              {busy === 'record' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Circle className="mr-1.5 h-4 w-4 fill-current" />}{t('teamRofl.prompt.launchRecord')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** ● REC 03:12 · Pause · Arrêter — the recording attaches to the game's review on the sheet when it stops. */
function RecordingBar({ onSaved }: { onSaved: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const capture = useReviewCapture()
  const [now, setNow] = useState(Date.now())
  const [canPause, setCanPause] = useState(false)
  const [stopping, setStopping] = useState(false)
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  useEffect(() => { void window.api.reviewCaptureState?.().then((s) => setCanPause(s.canPause)).catch(() => {}) }, [])
  const a = capture.active
  if (!a) return null
  const paused = a.pauses.some((p) => p.to === null)

  const togglePause = async () => {
    const ok = paused ? await window.api.reviewResume!() : await window.api.reviewPause!()
    if (ok) { if (paused) capture.resume(); else capture.pause() }
  }
  const stop = async () => {
    setStopping(true)
    try {
      void window.api.reviewIndicator?.(false, null).catch(() => {})
      const res = await window.api.stopCapture()
      if (!res.stopped || !res.filePath) throw new Error('CAPTURE_STOP_FAILED')
      await window.api.teamSessionReviewUpdate(a.reviewId, { recordingLocalPath: res.filePath, status: 'done' })
      capture.clear()
      toast({ title: t('teamRofl.recordingSaved', { n: a.gameIndex }) })
      onSaved()
    } catch {
      toast({ title: t('teamRofl.recordFailed'), variant: 'destructive' })
    } finally {
      setStopping(false)
    }
  }

  return (
    <span className="flex items-center gap-2" role="status" aria-live="polite">
      <span className={cn('inline-flex items-center gap-1.5 font-semibold tabular-nums', paused ? 'text-ink-low' : 'text-fatale')}>
        <Circle className={cn('h-2.5 w-2.5 fill-current', !paused && 'animate-pulse')} aria-hidden />
        {paused ? t('teamRofl.bar.paused') : t('teamRofl.bar.recording', { n: a.gameIndex })} {elapsedLabel(recordedMs(a.startedAt, a.pauses, now))}
      </span>
      {canPause && (
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2" onClick={() => { void togglePause() }} disabled={stopping}>
          {paused ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}{paused ? t('teamRofl.bar.resume') : t('teamRofl.bar.pause')}
        </Button>
      )}
      <Button size="sm" variant="destructive" className="h-7 gap-1 px-2" onClick={() => { void stop() }} disabled={stopping}>
        {stopping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5" aria-hidden />}{t('teamRofl.bar.stop')}
      </Button>
    </span>
  )
}
