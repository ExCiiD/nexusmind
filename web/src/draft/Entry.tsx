import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import './draftRoom.css'
import { sb } from '../supabase'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
import {
  autoLinkErrorCode, createRoomIfMissing, formatCountdown, openAutoRoom, readDraftGate, waitView,
  type AutoLinkErrorCode, type DraftGate,
} from '@/lib/draftAutoLinkCore'
import { DraftRoomPage } from './DraftRoomPage'
import { draftBaseUrl, readLinkToken } from './useDraftRoom'

/**
 * Drafter, link made with the event (SPEC_DRAFTER_11-12.md 5.10): what `/draft/<série>` shows before the room exists.
 * The gate (RPC draft_series_gate) answers for a link token or a member of team A. Before the scheduled time: a
 * countdown. After it: « la salle s'ouvre dès que <A> arrive », for as long as it takes. The holder's page opens the
 * room by itself at the time, the holder and the staff can open earlier, and any member of A can open once it is time.
 * A series launched by hand, an open room or a gate that does not answer: the room, exactly as before.
 */

const POLL_MS = 20_000
const TICK_MS = 1000

type Open = Extract<DraftGate, { state: 'waiting' | 'open' }>

function AscendMark() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
      <path d="M12 3 4 21M12 3l8 18M7.5 14h9" />
    </svg>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const { t, i18n } = useTranslation()
  const fr = i18n.language.startsWith('fr')
  return (
    <div className="dr">
      <header className="top">
        <div className="brand">
          <AscendMark />
          <b>Ascend</b>
          <span>{t('draftRoom.top.brand')}</span>
        </div>
        <div className="sp" />
        <button type="button" className="btn" onClick={() => void i18n.changeLanguage(fr ? 'en' : 'fr')} aria-label={t('draftRoom.top.langSwitch')} title={t('draftRoom.top.langSwitch')}>
          {fr ? 'EN' : 'FR'}
        </button>
      </header>
      <div className="full">{children}</div>
    </div>
  )
}

function Card({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="card" role="status">
      <b>{title}</b>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}

function Waiting({ gate, offset, busy, error, onOpen }: { gate: Open; offset: number; busy: boolean; error: AutoLinkErrorCode | null; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now() + offset), TICK_MS)
    return () => clearInterval(h)
  }, [offset])
  const view = waitView(gate, now)
  const at = new Date(gate.scheduledAt)
  const when = `${at.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })} · ${at.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}`
  const kind = gate.kind && i18n.exists(`draftRoom.event.${gate.kind}`) ? t(`draftRoom.event.${gate.kind}`) : t('draftRoom.event.other')
  return (
    <Card title={`${gate.teamAName} vs ${gate.teamBName}`} text={`${kind} · ${when}`}>
      {view === 'countdown' ? (
        <>
          <span className="cond" style={{ color: 'var(--low)', fontWeight: 700, fontSize: 12 }}>{t('draftAutoLink.wait.opensIn')}</span>
          <span className="mono" style={{ color: 'var(--hi)', fontSize: 34, fontWeight: 800, lineHeight: 1 }} aria-live="off">
            {formatCountdown(Date.parse(gate.scheduledAt) - now, t('draftAutoLink.wait.dayUnit'))}
          </span>
        </>
      ) : (
        <p>{gate.member ? t(gate.holder ? 'draftAutoLink.wait.lateHolder' : 'draftAutoLink.wait.lateMember') : t('draftAutoLink.wait.late', { team: gate.teamAName })}</p>
      )}
      {gate.canOpen && (
        <button type="button" className={`btn${view === 'late' ? ' primary lg' : ''}`} disabled={busy} onClick={onOpen}>
          {busy ? t('draftAutoLink.wait.opening') : t(view === 'countdown' ? 'draftAutoLink.wait.openNow' : 'draftAutoLink.wait.openRoom')}
        </button>
      )}
      {error && <p role="alert" style={{ color: 'var(--red)' }}>{t(`draftAutoLink.errors.${error}`)}</p>}
      <p style={{ color: 'var(--dim)', fontSize: 12 }}>{t('draftAutoLink.wait.keepOpen')}</p>
    </Card>
  )
}

export function DraftRoomEntry() {
  const { seriesId = '' } = useParams()
  const { t } = useTranslation()
  // Read once: it moves the token from the address bar to the tab's storage, where the room finds it again.
  const [token] = useState(() => readLinkToken(seriesId, location.hash))
  const [gate, setGate] = useState<DraftGate | null | undefined>(undefined)
  const [offset, setOffset] = useState(0)
  const [room, setRoom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AutoLinkErrorCode | null>(null)
  const { champions } = useAllChampions()
  const version = useDdragonVersion()
  const autoOpened = useRef(false)

  const refresh = useCallback(async () => {
    const g = await readDraftGate(sb, seriesId, token).catch(() => null)
    if (g && 'serverTime' in g) setOffset(Date.parse(g.serverTime) - Date.now())
    setGate(g)
  }, [seriesId, token])

  useEffect(() => { void refresh() }, [refresh])

  // A series launched by hand, a gate that does not answer, or a room already open: the room as before. The holder of
  // an open series first makes sure the room exists (a claim whose room creation failed is retried here).
  useEffect(() => {
    if (room || gate === undefined) return
    if (gate === null || gate.state === 'manual') { setRoom(true); return }
    if (gate.state !== 'open') return
    if (!gate.holder || champions.length < 150) { if (!gate.holder) setRoom(true); return }
    void (async () => {
      const { data } = await sb.auth.getSession()
      const jwt = data.session?.access_token
      if (jwt) await createRoomIfMissing(draftBaseUrl(), jwt, seriesId, champions.map((c) => c.key), version.split('.').slice(0, 3).join('.')).catch(() => undefined)
      setRoom(true)
    })()
  }, [gate, room, champions, version, seriesId])

  // Waiting: check again regularly (another member may have opened, the time may have moved).
  const waiting = gate && gate.state === 'waiting'
  useEffect(() => {
    if (!waiting) return
    const h = setInterval(() => { void refresh() }, POLL_MS)
    return () => clearInterval(h)
  }, [waiting, refresh])

  const open = useCallback(async () => {
    if (busy || champions.length < 150) return
    setBusy(true)
    setError(null)
    try {
      await openAutoRoom(sb, draftBaseUrl(), seriesId, champions.map((c) => c.key), version.split('.').slice(0, 3).join('.'))
      setRoom(true)
    } catch (err) {
      setError(autoLinkErrorCode(err))
      void refresh()
    } finally {
      setBusy(false)
    }
  }, [busy, champions, version, seriesId, refresh])

  // The holder's page opens the room by itself at the scheduled time (once).
  useEffect(() => {
    if (!gate || gate.state !== 'waiting' || !gate.holder || !gate.canOpen || autoOpened.current) return
    const due = Date.parse(gate.scheduledAt) - (Date.now() + offset)
    const h = setTimeout(() => {
      if (champions.length < 150) return
      autoOpened.current = true
      void open()
    }, Math.max(0, due))
    return () => clearTimeout(h)
  }, [gate, offset, champions, open])

  // Everybody else checks again right at the time.
  useEffect(() => {
    if (!gate || gate.state !== 'waiting' || gate.holder) return
    const due = Date.parse(gate.scheduledAt) - (Date.now() + offset)
    if (due < 0) return
    const h = setTimeout(() => { void refresh() }, due + 500)
    return () => clearTimeout(h)
  }, [gate, offset, refresh])

  if (room) return <DraftRoomPage />
  if (gate === undefined || (gate && gate.state === 'open')) {
    return <Shell><Card title={t('draftRoom.gate.loadingTitle')} text={t('draftRoom.gate.loadingText')} /></Shell>
  }
  if (gate === null) return null
  if (gate.state === 'unknown' || (gate.state === 'forbidden' && token)) {
    return <Shell><Card title={t('draftAutoLink.wait.revokedTitle')} text={t('draftAutoLink.wait.revokedText')} /></Shell>
  }
  if (gate.state === 'forbidden') {
    return (
      <Shell>
        <Card title={t('draftRoom.gate.forbiddenTitle')} text={t('draftRoom.gate.forbiddenText')}>
          <Link className="btn primary" to="/">{t('draftRoom.gate.signIn')}</Link>
        </Card>
      </Shell>
    )
  }
  if (gate.state !== 'waiting') return null
  return <Shell><Waiting gate={gate} offset={offset} busy={busy} error={error} onOpen={() => { void open() }} /></Shell>
}
