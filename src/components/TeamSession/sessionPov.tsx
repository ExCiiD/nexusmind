/**
 * POV of the team session games on YouTube (03/12, Back piste 1, src/lib/sessionPovsCore.ts; migration
 * 20261203120000_session_povs). Everything here hides itself while the server lacks it: a call that is missing or
 * rejects leaves the screens as they were, without an error.
 * - PovConsentBlock: the two switches of a group's sharing settings (publish my POV, with the sound).
 * - PovStrip: a session's POV, game by game, on its sheet; a player takes their own off.
 * - PovSheetProvider + usePovReplay: « Revoir » on ANOTHER player's sheet opens their POV in an embedded player.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { appEmbedUrl } from '@/lib/youtubeEmbed'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Trash2 } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { SessionPov, SessionPovConsent, SessionPovsApi } from '@/lib/sessionPovs'
import type { PuuidStatus } from '@/lib/collab'
import { povEmbedUrl, povStartSec, povWatchUrl } from '@/lib/sessionPovsCore'

const api = (): Partial<SessionPovsApi> => (typeof window !== 'undefined' ? (window.api as unknown as Partial<SessionPovsApi>) : {})

/* ── Consent, in « Ce que ce groupe peut voir » ── */

/** `onEnabled`: the page says « the videos never leave your PC » only while the POV are not published. */
/**
 * `riotStatus`: my Riot ID check in this group (GroupMember.puuidStatus). The server accepts a POV only for a game played
 * with one of my verified Riot accounts (Cyber PV1): while mine is not verified, the block says it before a POV is refused.
 */
export function PovConsentBlock({ groupId, disabled, onEnabled, riotStatus }: { groupId: string; disabled?: boolean; onEnabled?: (on: boolean) => void; riotStatus?: PuuidStatus | null }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [consent, setConsent] = useState<SessionPovConsent | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const get = api().povConsentGet
    if (!get) return undefined
    let alive = true
    // Any failure (the migration not applied, offline): the block stays hidden.
    get(groupId).then((c) => { if (alive && c && typeof c.enabled === 'boolean') setConsent(c) }).catch(() => undefined)
    return () => { alive = false }
  }, [groupId])
  useEffect(() => { onEnabled?.(!!consent?.enabled) }, [consent?.enabled, onEnabled])
  if (!consent) return null
  const save = async (patch: Partial<SessionPovConsent>) => {
    const before = consent
    setConsent({ ...consent, ...patch })
    setSaving(true)
    try { await api().povConsentSet!(groupId, patch) } catch {
      setConsent(before)
      toast({ title: t('pov.saveFailed'), variant: 'destructive' })
    } finally { setSaving(false) }
  }
  return (
    <div className="space-y-1.5 border-t border-hextech-border-dim pt-2" data-testid="pov-consent">
      <label className="flex items-center justify-between gap-3 text-sm text-hextech-text">
        <span>{t('pov.consent.publish')}</span>
        <Switch checked={consent.enabled} disabled={disabled || saving} onCheckedChange={(v) => { void save({ enabled: v }) }} />
      </label>
      <label className={cn('flex items-center justify-between gap-3 pl-4 text-sm text-hextech-text', !consent.enabled && 'opacity-60')}>
        <span>{t('pov.consent.audio')}</span>
        <Switch checked={consent.audio} disabled={disabled || saving || !consent.enabled} onCheckedChange={(v) => { void save({ audio: v }) }} />
      </label>
      <p className="text-xs text-hextech-text-dim">{t('pov.consent.hint')} {t('pov.consent.verifiedRule')}</p>
      {consent.enabled && riotStatus !== 'verified' && (
        <p role="status" className="rounded border border-grave/50 bg-grave/10 px-2 py-1 text-xs text-ink" data-testid="pov-unverified">
          {t(riotStatus === 'conflict' ? 'pov.consent.unverifiedConflict' : 'pov.consent.unverified')}
        </p>
      )}
    </div>
  )
}

/* ── A session's POV ── */

/** The POV of a session I may read; `supported` false while the server lacks them (then nothing shows). */
export function useSessionPovs(sessionId: string | null) {
  const [state, setState] = useState<{ id: string | null; povs: SessionPov[]; supported: boolean }>({ id: null, povs: [], supported: false })
  const load = useCallback(async () => {
    const list = api().povsOfSession
    if (!sessionId || !list) return
    try {
      const povs = await list(sessionId)
      if (!Array.isArray(povs)) throw new Error('NOT_AVAILABLE')
      setState({ id: sessionId, povs, supported: true })
    } catch {
      setState({ id: sessionId, povs: [], supported: false })
    }
  }, [sessionId])
  useEffect(() => { void load() }, [load])
  const ready = state.id === sessionId
  return { povs: ready ? state.povs : [], supported: ready && state.supported, reload: load }
}

/** On the session's sheet: « POV : G1 Kaito, Nyra · G2 … », and « Retirer ma POV » for mine. */
export function PovStrip({ sessionId, games, myUserId, nameOf }: {
  sessionId: string
  games: Array<{ gameId: string; index: number }>
  myUserId: string | null
  nameOf: (id: string) => string
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { povs, supported, reload } = useSessionPovs(sessionId)
  const [open, setOpen] = useState<SessionPov | null>(null)
  if (!supported) return null
  const removeMine = async (pov: SessionPov) => {
    try {
      await api().povDeleteMine!(pov.sessionGameId)
      toast({ title: t('pov.removed') })
      void reload()
    } catch { toast({ title: t('pov.removeFailed'), variant: 'destructive' }) }
  }
  const byGame = games.map((g) => ({ g, list: povs.filter((p) => p.sessionGameId === g.gameId) })).filter((x) => x.list.length > 0)
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 px-1 text-[13px]" data-testid="pov-strip">
      <span className="font-semibold text-ink-hi">{t('pov.title')}</span>
      {byGame.length === 0 ? <span className="text-ink-low">{t('pov.none')}</span> : byGame.map(({ g, list }) => (
        <span key={g.gameId} className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-brand">G{g.index}</span>
          {list.map((p) => (
            <span key={p.userId} className="inline-flex items-center gap-1 rounded-full border border-rule-strong pl-2 pr-1">
              <button type="button" onClick={() => setOpen(p)} className="text-ink-hi hover:text-brand" title={t('pov.watch', { name: nameOf(p.userId) })}>
                {p.userId === myUserId ? t('pov.mine') : nameOf(p.userId)}{!p.withAudio && <span className="ml-1 text-[11px] text-ink-low">{t('pov.muted')}</span>}
              </button>
              {p.userId === myUserId && (
                <button type="button" onClick={() => { void removeMine(p) }} aria-label={t('pov.removeMine', { n: g.index })} title={t('pov.removeMine', { n: g.index })}
                  className="flex h-5 w-5 items-center justify-center rounded-full text-ink-low hover:text-fatale"><Trash2 className="h-3 w-3" aria-hidden /></button>
              )}
            </span>
          ))}
        </span>
      ))}
      <PovPlayer pov={open} startSec={0} title={open ? nameOf(open.userId) : ''} onClose={() => setOpen(null)} />
    </div>
  )
}

/* ── « Revoir » on another player's sheet ── */

interface PovReplay {
  /** The sheet's player's POV of this session game, null when they published none. */
  povOf: (gameId: string) => SessionPov | null
  play: (pov: SessionPov, vodSeekSec: number, label: string) => void
}
const PovReplayContext = createContext<PovReplay | null>(null)

/** The sheet's context: set only when the sheet is someone else's and the server has the POV (else « Revoir » is unchanged). */
export const usePovReplay = () => useContext(PovReplayContext)

export function PovSheetProvider({ sessionId, userId, myUserId, name, children }: { sessionId: string | null; userId: string | null; myUserId: string | null; name: string; children: ReactNode }) {
  const other = !!userId && !!myUserId && userId !== myUserId
  const { povs, supported } = useSessionPovs(other ? sessionId : null)
  const [playing, setPlaying] = useState<{ pov: SessionPov; start: number; label: string } | null>(null)
  const value = useMemo<PovReplay | null>(() => (other && supported ? {
    povOf: (gameId) => povs.find((p) => p.sessionGameId === gameId && p.userId === userId) ?? null,
    play: (pov, seek, label) => setPlaying({ pov, start: povStartSec(seek, pov.videoOffsetSec), label }),
  } : null), [other, supported, povs, userId])
  return (
    <PovReplayContext.Provider value={value}>
      {children}
      {value && <PovPlayer pov={playing?.pov ?? null} startSec={playing?.start ?? 0} title={`${name} · ${playing?.label ?? ''}`} onClose={() => setPlaying(null)} />}
    </PovReplayContext.Provider>
  )
}

/** The embedded player (youtube-nocookie, sandboxed), with « Ouvrir sur YouTube » when the embed is refused. */
export function PovPlayer({ pov, startSec, title, onClose }: { pov: SessionPov | null; startSec: number; title: string; onClose: () => void }) {
  const { t } = useTranslation()
  let embed: string | null = null
  let watch: string | null = null
  try { if (pov) { embed = appEmbedUrl(povEmbedUrl(pov.youtubeVideoId, startSec)); watch = povWatchUrl(pov.youtubeVideoId, startSec) } } catch { embed = null }
  return (
    <Dialog open={!!pov} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-4xl">
        <DialogTitle className="pr-8">{title}</DialogTitle>
        <DialogDescription className="sr-only">{t('pov.playerHint')}</DialogDescription>
        {embed && (
          <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
            <iframe src={embed} title={title} className="h-full w-full" sandbox="allow-scripts allow-same-origin allow-presentation"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </div>
        )}
        {watch && (
          <a href={watch} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand hover:underline">
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />{t('pov.openOnYoutube')}
          </a>
        )}
        {pov && !pov.withAudio && <p className="text-xs text-ink-low">{t('pov.mutedHint')}</p>}
      </DialogContent>
    </Dialog>
  )
}
