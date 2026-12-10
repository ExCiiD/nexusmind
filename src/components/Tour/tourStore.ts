// 10/12: the guided tour's state (open / closed) and what the user chose about it, per local profile.
// « done » (finished, or « Ne plus montrer » ticked): never starts by itself again. « Passer » without the box: it
// comes back at the next launch. The Help page replays it at any time.
import { create } from 'zustand'

const key = (userId: string) => `ascend.tour.v1.${userId}`
/** Set by the UI harness (.harness/main.tsx) so screenshots of other pages never get the tour on top. */
export const TOUR_NO_AUTOSTART_KEY = 'ascend.tour.noAutostart'

function read(k: string): string | null {
  try { return localStorage.getItem(k) } catch { return null }
}
function write(k: string, v: string) {
  try { localStorage.setItem(k, v) } catch { /* private storage off: the tour may show again, nothing breaks */ }
}

export function tourDone(userId: string): boolean {
  return read(key(userId)) === 'done'
}
export function markTourDone(userId: string) {
  write(key(userId), 'done')
}
export function autostartBlocked(): boolean {
  return read(TOUR_NO_AUTOSTART_KEY) === '1'
}

interface TourState {
  open: boolean
  /** Started by hand (Help): finishing it changes nothing stored unless the box is ticked. */
  manual: boolean
  /** Shown once per run at most when started by itself. */
  autoShown: boolean
  start: (manual: boolean) => void
  stop: () => void
}

export const useTourStore = create<TourState>((set) => ({
  open: false,
  manual: false,
  autoShown: false,
  start: (manual) => set({ open: true, manual, autoShown: true }),
  stop: () => set({ open: false }),
}))
