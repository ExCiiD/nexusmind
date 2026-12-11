import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy, ExternalLink, Link2, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { autoLinkErrorCode, type AutoLinkErrorCode, type EventDraftLink } from '@/lib/draftAutoLinkCore'


/**
 * SPEC_DRAFTER_11-12.md 5.10: the Drafter link made with a scrim or tournament, in the slot's detail. The adverse link
 * goes to the other team's captain, the spectator link to anyone; the room opens at the slot's time. An older slot (or
 * one a cap skipped) offers « Créer le lien ». Nothing at all when the server does not have it yet.
 * Two shapes from one state: a block in the « Match » tab where the side panel is tall (≥ 1280 px), one line in the
 * header where it is wide and short (< 1280 px, no room for a block without an inner scroll).
 */
export interface EventDraftLinkState {
  /** undefined: nothing to show (loading, not deployed, or no API) */
  link: EventDraftLink | null | undefined
  busy: boolean
  error: AutoLinkErrorCode | null
  canCreate: boolean
  create: () => void
  openRoom: () => void
}

export function useEventDraftLink(eventId: string, startsAt: string): EventDraftLinkState {
  const [link, setLink] = useState<EventDraftLink | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AutoLinkErrorCode | null>(null)
  const api = window.api

  // startsAt: a moved slot moves its opening time
  useEffect(() => {
    let live = true
    setError(null)
    if (!api.draftEventLink) { setLink(undefined); return }
    api.draftEventLink(eventId).then((l) => { if (live) setLink(l) }, () => { if (live) setLink(undefined) })
    return () => { live = false }
  }, [api, eventId, startsAt])

  const create = useCallback(() => {
    if (!api.draftEnsureEventLink) return
    setBusy(true)
    setError(null)
    api.draftEnsureEventLink(eventId).then(setLink, (err) => setError(autoLinkErrorCode(err))).finally(() => setBusy(false))
  }, [api, eventId])

  const openRoom = useCallback(() => {
    if (!link) return
    // The web app opens the room on its own origin, the desktop the public address (signed-in member, no token).
    const onWeb = !api.cloudOpenWeb
    window.open(onWeb ? `/draft/${link.seriesId}` : link.memberLink, '_blank', 'noopener')
  }, [api, link])

  return { link, busy, error, canCreate: !!api.draftEnsureEventLink, create, openRoom }
}

function CopyButton({ label, full, url, small, className }: { label: string; full: string; url: string; small?: boolean; className?: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => { /* nothing to do */ })
  }
  return (
    <Button type="button" size="sm" variant="outline" className={cn('gap-1', small ? 'h-6 px-1.5 text-[11px]' : 'h-7 text-xs', className)} onClick={copy} title={url}
      aria-label={`${full} : ${t('draftAutoLink.card.copy')}`}>
      {copied ? <Check className="h-3 w-3" aria-hidden /> : <Copy className="h-3 w-3" aria-hidden />}
      {copied ? t('draftAutoLink.card.copied') : label}
    </Button>
  )
}

function useStateLabel(link: EventDraftLink | null | undefined): string {
  const { t, i18n } = useTranslation()
  if (!link) return ''
  if (link.status === 'ended') return t('draftAutoLink.card.ended')
  if (link.openedAt) return t('draftAutoLink.card.opened')
  const at = new Date(link.scheduledAt)
  return t('draftAutoLink.card.opensAt', {
    when: `${at.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })} · ${at.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}`,
  })
}

/** The block of the « Match » tab (wide screens). */
export function DraftLinkBlock({ s, className }: { s: EventDraftLinkState; className?: string }) {
  const { t } = useTranslation()
  const state = useStateLabel(s.link)
  if (s.link === undefined) return null
  return (
    <section className={cn('space-y-1.5 border-t border-hextech-border-dim pt-2', className)} aria-label={t('draftAutoLink.card.title')}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-hextech-text-dim">{t('draftAutoLink.card.title')}</h4>
        {s.link && <span className="truncate text-[11px] text-hextech-text">{state}</span>}
      </div>
      {s.link ? (
        <div className="flex items-center gap-1.5" title={t(s.link.adverseLink ? 'draftAutoLink.card.hint' : 'draftAutoLink.card.mineHint')}>
          {/* the side panel is narrow here: short labels, the full ones for screen readers and the tooltip */}
          {s.link.adverseLink && s.link.spectatorLink ? (
            <>
              <CopyButton className="min-w-0 flex-1" label={t('draftAutoLink.card.adverseShort')} full={t('draftAutoLink.card.adverse')} url={s.link.adverseLink} />
              <CopyButton className="min-w-0 flex-1" label={t('draftAutoLink.card.spectatorShort')} full={t('draftAutoLink.card.spectator')} url={s.link.spectatorLink} />
            </>
          ) : (
            // AL-3: a player who is not holder gets only their own link (no token)
            <CopyButton className="min-w-0 flex-1" label={t('draftAutoLink.card.mine')} full={t('draftAutoLink.card.mine')} url={s.link.memberLink} />
          )}
          <Button type="button" size="sm" variant="outline" className="h-7 w-7 shrink-0 p-0" onClick={s.openRoom} aria-label={t('draftAutoLink.card.openRoom')} title={t('draftAutoLink.card.openRoom')}>
            <ExternalLink className="h-3 w-3" aria-hidden />
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-hextech-text-dim">{t('draftAutoLink.card.none')}</p>
          {s.canCreate && (
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={s.busy} onClick={s.create}>
              {s.busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Link2 className="h-3 w-3" aria-hidden />}
              {t('draftAutoLink.card.create')}
            </Button>
          )}
        </div>
      )}
      {s.error && <p role="alert" className="text-[11px] text-hextech-red">{t(`draftAutoLink.errors.${s.error}`)}</p>}
    </section>
  )
}

/** One line at the end of the header's date line (narrow screens): the same actions, no title. */
export function DraftLinkInline({ s, className }: { s: EventDraftLinkState; className?: string }) {
  const { t } = useTranslation()
  const state = useStateLabel(s.link)
  if (s.link === undefined) return null
  return (
    <span className={cn('ml-auto flex items-center gap-1', className)} role="group" aria-label={t('draftAutoLink.card.title')} title={s.link ? `${state} · ${t(s.link.adverseLink ? 'draftAutoLink.card.hint' : 'draftAutoLink.card.mineHint')}` : undefined}>
      {s.link ? (
        <>
          {s.link.adverseLink && s.link.spectatorLink ? (
            <>
              <CopyButton small label={t('draftAutoLink.card.adverse')} full={t('draftAutoLink.card.adverse')} url={s.link.adverseLink} />
              <CopyButton small label={t('draftAutoLink.card.spectator')} full={t('draftAutoLink.card.spectator')} url={s.link.spectatorLink} />
            </>
          ) : (
            <CopyButton small label={t('draftAutoLink.card.mine')} full={t('draftAutoLink.card.mine')} url={s.link.memberLink} />
          )}
          <Button type="button" size="sm" variant="outline" className="h-6 w-6 p-0" onClick={s.openRoom} aria-label={t('draftAutoLink.card.openRoom')} title={t('draftAutoLink.card.openRoom')}>
            <ExternalLink className="h-3 w-3" aria-hidden />
          </Button>
        </>
      ) : s.canCreate ? (
        <Button type="button" size="sm" variant="outline" className="h-6 gap-1 px-1.5 text-[11px]" disabled={s.busy} onClick={s.create} title={s.error ? t(`draftAutoLink.errors.${s.error}`) : undefined}>
          {s.busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Link2 className="h-3 w-3" aria-hidden />}
          {t('draftAutoLink.card.create')}
        </Button>
      ) : null}
      {s.error && <span role="alert" className="max-w-[16rem] truncate text-[11px] text-hextech-red">{t(`draftAutoLink.errors.${s.error}`)}</span>}
    </span>
  )
}
