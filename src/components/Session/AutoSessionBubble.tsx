import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Pencil, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useVisiblePolling } from '@/hooks/useVisiblePolling'
import { DockPortal } from '@/components/Layout/NoticeDock'

/** The active session is looked at every minute while the window is visible, and when it regains focus. */
const POLL_MS = 60_000

/**
 * User decision 27/11: a session starts by itself when the Record starts a game, even without objective or KPI.
 * While that active session has neither (`getActiveSession().needsObjective`, not dismissed yet), a small bubble offers to
 * add one. Closing it is stored per session by the main process (`dismissObjectivePrompt`), so it never comes back for it.
 * Same family as the announcement bubbles (fixed corner, only the card takes clicks); placed bottom-left of the content
 * so it does not sit over the job pill or the announcements on the right.
 * Review v2 (V-17): after 8 s it folds into a one-line pill, so it no longer covers the page; a click opens it again.
 */
const FOLD_MS = 8_000

export function AutoSessionBubble() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [pending, setPending] = useState<string | null>(null)
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [folded, setFolded] = useState(false)

  useVisiblePolling(async () => {
    try {
      const s = await window.api.getActiveSession()
      setPending(s?.needsObjective && s?.id ? String(s.id) : null)
    } catch {
      setPending(null)
    }
  }, POLL_MS)

  useEffect(() => {
    setFolded(false)
    if (!pending) return
    const id = window.setTimeout(() => setFolded(true), FOLD_MS)
    return () => window.clearTimeout(id)
  }, [pending])

  // Not over the record player (UI/UX review R-6, 29/11): it covered the bar at 1280 px. It shows again on the other pages.
  if (/^\/record\/[^/]+/.test(pathname)) return null
  if (!pending || closed.has(pending)) return null

  const close = () => {
    setClosed((prev) => new Set(prev).add(pending))
    window.api.dismissObjectivePrompt(pending).catch(() => {})
  }
  const edit = () => {
    close()
    navigate('/session?modify=1')
  }

  // F-7 (final review): the full card only where it is about the page (Dashboard, Session); elsewhere it is the small pill, never over a table.
  const aboutThisPage = pathname === '/' || pathname.startsWith('/session')
  if (folded || !aboutThisPage) {
    return (
      <DockPortal side="start" fixedClassName="pointer-events-none fixed bottom-4 left-[17rem] z-toast" className="hidden md:block">
        <button type="button" onClick={() => setFolded(false)} aria-expanded={false}
          className="pointer-events-auto flex h-7 items-center gap-1.5 rounded-full border border-rule-strong bg-surface px-3 text-xs font-medium text-ink-hi shadow-menu hover:bg-raised"
          data-testid="auto-session-pill">
          <Sparkles className="h-4 w-4 shrink-0 text-brand" aria-hidden />{t('session.autoBubble.title')}
        </button>
      </DockPortal>
    )
  }

  return (
    // Audit v2 (07/12): one low line (text, action, close) instead of a 140 px card: the dock it sits in takes that height
    // from the page, so the dashboard keeps room to fit at 1024 × 768.
    <DockPortal side="start" fixedClassName="pointer-events-none fixed bottom-4 left-[17rem] z-toast max-w-[calc(100vw-18rem)]" className="hidden max-w-[640px] md:block">
      <div role="status" className="pointer-events-auto flex items-center gap-3 rounded-lg border border-hextech-gold/50 bg-hextech-dark/95 px-3 py-2 shadow-lg backdrop-blur" data-testid="auto-session-bubble">
        <Sparkles className="h-4 w-4 shrink-0 text-hextech-gold" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight text-hextech-gold-bright">{t('session.autoBubble.title')}</p>
          <p className="text-xs leading-snug text-hextech-text">{t('session.autoBubble.body')}</p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5" onClick={edit}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />{t('session.autoBubble.edit')}
        </Button>
        <button type="button" onClick={close} aria-label={t('session.autoBubble.close')} title={t('session.autoBubble.close')} className="shrink-0 text-hextech-text-dim hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>
    </DockPortal>
  )
}
