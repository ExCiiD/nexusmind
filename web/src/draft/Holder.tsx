// Drafter lot 4 (front): what the holder (and the members who may take over) can do besides playing: links, hand-over,
// take-over, closing the series. Nothing here changes the protocol of the room; a right moves only with a FRESH JWT (DR2).
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sb } from '../supabase'
import { draftLinksKey, draftShortLink } from '@/lib/draftLaunchCore'
import type { ClientMessage, Snapshot } from './client'
import { clockText } from './derive'
import { useNow } from './parts'

/** The connected members the holder may hand the draft to: `connectedMembers` of the snapshot sent to the holder (read when present). */
export function connectedMembers(snap: Snapshot): string[] {
  const m = (snap as Snapshot & { connectedMembers?: unknown }).connectedMembers
  return Array.isArray(m) ? m.filter((x): x is string => typeof x === 'string' && x !== snap.holderUid) : []
}

/** Ascend names of some user ids, read under the holder's own session (RLS: members of the same group only). */
export function useMemberNames(uids: string[]): Record<string, string> {
  const [names, setNames] = useState<Record<string, string>>({})
  const key = uids.join(',')
  useEffect(() => {
    if (uids.length === 0) return
    let alive = true
    void sb.from('group_members').select('user_id, display_name').in('user_id', uids).then(({ data }) => {
      if (!alive || !data) return
      setNames((n) => ({ ...n, ...Object.fromEntries((data as { user_id: string; display_name: string | null }[]).map((r) => [r.user_id, r.display_name ?? '']).filter(([, v]) => v)) }))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the list
  }, [key])
  return names
}

export interface LinkTokens { adverse?: string; spectator?: string }

/** The tokens of the links: the ones of the creation (same tab family) and the ones regenerated in this room. */
export function readStoredLinks(seriesId: string): LinkTokens {
  try {
    const raw = sessionStorage.getItem(draftLinksKey(seriesId))
    return raw ? (JSON.parse(raw) as LinkTokens) : {}
  } catch {
    return {}
  }
}

function CopyRow({ label, hint, url, onRegenerate, regenerateLabel }: { label: string; hint: string; url: string | null; onRegenerate: () => void; regenerateLabel: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="hl">
      <div className="hl-h"><b>{label}</b><span>{hint}</span></div>
      <div className="hl-r">
        <input readOnly value={url ?? t('draftRoom.holder.linkHidden')} onFocus={(e) => e.currentTarget.select()} aria-label={label} className="hl-in" />
        <button type="button" className="btn" disabled={!url} onClick={() => { void navigator.clipboard?.writeText(url!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => {}) }}>
          {copied ? t('draftRoom.holder.copied') : t('draftRoom.holder.copy')}
        </button>
        {confirm ? (
          <>
            <button type="button" className="btn danger" onClick={() => { setConfirm(false); onRegenerate() }}>{t('draftRoom.holder.regenerateYes')}</button>
            <button type="button" className="btn" onClick={() => setConfirm(false)}>{t('draftRoom.holder.no')}</button>
          </>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirm(true)}>{regenerateLabel}</button>
        )}
      </div>
    </div>
  )
}

export function HolderSheet({ snap, seriesId, links, clockOffset, send, onClose }: {
  snap: Snapshot
  seriesId: string
  links: LinkTokens
  clockOffset: number
  send: (m: ClientMessage) => boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const members = connectedMembers(snap)
  const names = useMemberNames(members)
  const tr = snap.transfer?.direction === 'out' ? snap.transfer : null
  const now = useNow(!!tr, 500)
  const left = tr ? Math.max(0, tr.expiresAt - (now + clockOffset)) : 0
  useEffect(() => {
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const nameOf = (uid: string) => names[uid] || t('draftRoom.holder.someone')
  return (
    <div className="sheet-back" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t('draftRoom.holder.title')} tabIndex={-1} ref={ref}>
        <div className="sheet-h"><b>{t('draftRoom.holder.title')}</b><button type="button" className="btn" onClick={onClose}>{t('draftRoom.holder.close')}</button></div>

        <section aria-label={t('draftRoom.holder.links')}>
          <div className="sheet-t">{t('draftRoom.holder.links')}</div>
          <CopyRow label={t('draftRoom.holder.adverse')} hint={t('draftRoom.holder.adverseHint')} url={links.adverse ? draftShortLink(seriesId, links.adverse) : null}
            onRegenerate={() => send({ type: 'revokeLink', link: 'adverse' })} regenerateLabel={t('draftRoom.holder.regenerate')} />
          <CopyRow label={t('draftRoom.holder.spectator')} hint={t('draftRoom.holder.spectatorHint')} url={links.spectator ? draftShortLink(seriesId, links.spectator) : null}
            onRegenerate={() => send({ type: 'revokeLink', link: 'spectateur' })} regenerateLabel={t('draftRoom.holder.regenerate')} />
          <p className="sheet-p">{t('draftRoom.holder.linksHelp')}</p>
        </section>

        <section aria-label={t('draftRoom.holder.transfer')}>
          <div className="sheet-t">{t('draftRoom.holder.transfer')}</div>
          {tr ? (
            <p className="sheet-p" role="status">{t('draftRoom.holder.transferSent', { name: tr.to ? nameOf(tr.to) : t('draftRoom.holder.someone'), time: clockText(left) })}</p>
          ) : members.length === 0 ? (
            <p className="sheet-p">{t('draftRoom.holder.transferNone')}</p>
          ) : (
            <ul className="sheet-l">
              {members.map((uid) => (
                <li key={uid}>
                  <span>{nameOf(uid)}</span>
                  <button type="button" className="btn" onClick={() => send({ type: 'transferRequest', uid })}>{t('draftRoom.holder.transferTo')}</button>
                </li>
              ))}
            </ul>
          )}
          <p className="sheet-p">{t('draftRoom.holder.transferHelp')}</p>
        </section>

        <section aria-label={t('draftRoom.holder.close2')}>
          <div className="sheet-t">{t('draftRoom.holder.close2')}</div>
          {confirmClose ? (
            <div className="hl-r">
              <span className="sheet-p" style={{ flex: 1 }}>{t('draftRoom.holder.closeAsk')}</span>
              <button type="button" className="btn" onClick={() => setConfirmClose(false)}>{t('draftRoom.holder.no')}</button>
              <button type="button" className="btn danger" onClick={() => { send({ type: 'closeSeries' }); onClose() }}>{t('draftRoom.holder.closeYes')}</button>
            </div>
          ) : (
            <div className="hl-r"><span className="sheet-p" style={{ flex: 1 }}>{t('draftRoom.holder.closeHelp')}</span><button type="button" className="btn danger" onClick={() => setConfirmClose(true)}>{t('draftRoom.holder.closeSeries')}</button></div>
          )}
        </section>
      </div>
    </div>
  )
}

/** The member's strip: a hand-over offered to them, or the holder gone for 2 minutes (« Prendre la main »). A fresh JWT goes with the answer. */
export function MemberStrip({ snap, send, freshJwt }: { snap: Snapshot; send: (m: ClientMessage) => boolean; freshJwt: () => Promise<string | null> }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const incoming = snap.transfer?.direction === 'in'
  if (!incoming && !snap.holderAway) return null
  const answer = async (accepter: boolean) => {
    setBusy(true)
    try {
      if (!accepter) send({ type: 'transferAnswer', accepter: false })
      else {
        const jwt = await freshJwt()
        if (jwt) send({ type: 'transferAnswer', accepter: true, jwt })
      }
    } finally { setBusy(false) }
  }
  const takeOver = async () => {
    setBusy(true)
    try {
      const jwt = await freshJwt()
      if (jwt) send({ type: 'takeOver', jwt })
    } finally { setBusy(false) }
  }
  return (
    <div className="banner info" role="alert">
      <div className="pi" aria-hidden>!</div>
      <div className="pt"><b>{incoming ? t('draftRoom.holder.incoming') : t('draftRoom.holder.away')}</b><span>{incoming ? t('draftRoom.holder.incomingHelp') : t('draftRoom.holder.awayHelp')}</span></div>
      <div className="acts">
        {incoming ? (
          <>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void answer(true)}>{t('draftRoom.holder.accept')}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => void answer(false)}>{t('draftRoom.holder.refuse')}</button>
          </>
        ) : (
          <button type="button" className="btn primary" disabled={busy} onClick={() => void takeOver()}>{t('draftRoom.holder.takeOver')}</button>
        )}
      </div>
    </div>
  )
}
