import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { setIncomingBracket, takenBracket } from './bracketIncoming'

/**
 * 06/12 (Import de brackets sans payer): when the browser extension sends a bracket (ascend:// link), takes it from
 * the main process and opens Management › Tournois, where the staff picks the tournament and checks it on the
 * confirmation screen. Desktop only (the web app has no link handler); renders nothing.
 */
export function BracketImportNav() {
  const navigate = useNavigate()
  useEffect(() => {
    const api = window.api as { bracketImportTake?: () => Promise<unknown>; onBracketImport?: (cb: () => void) => () => void }
    if (typeof api.bracketImportTake !== 'function') return undefined
    const take = () => {
      void api.bracketImportTake!().then((p) => {
        if (!p) return
        // { payload, receivedAt }: the 10 minutes count from the link's arrival in the main process (Cyber PP4).
        const taken = takenBracket(p)
        if (!taken) return
        setIncomingBracket(taken.payload, taken.receivedAt, Date.now())
        navigate('/planning?tab=tournois')
      }).catch(() => {})
    }
    take()
    return api.onBracketImport?.(take)
  }, [navigate])
  return null
}
