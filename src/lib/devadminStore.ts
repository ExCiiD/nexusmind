import { create } from 'zustand'
import type { Group } from './collab'
import type { DevAdminRole, DevAdminSession } from './devadminCore'
import { clearQueryCache } from './queryCache'

/**
 * 11/12/2026 · the DevAdmin view in the renderer (src/lib/devadminCore.ts). While it is open, the app's group list is
 * the viewed group alone, with the chosen role as my role (useCollab), and the banner shows. Opening, switching the
 * role or closing drops every cached page (another role sees other data).
 */
interface DevAdminState {
  session: DevAdminSession | null
  group: Group | null
  busy: boolean
}
export const useDevAdminStore = create<DevAdminState>(() => ({ session: null, group: null, busy: false }))

export const devAdminActive = () => useDevAdminStore.getState().session !== null

export async function openDevAdminView(groupId: string, role: DevAdminRole): Promise<void> {
  useDevAdminStore.setState({ busy: true })
  try {
    const opened = await window.api.devAdminOpen?.(groupId, role)
    if (!opened) return
    clearQueryCache()
    useDevAdminStore.setState({ session: opened.session, group: opened.group })
  } finally {
    useDevAdminStore.setState({ busy: false })
  }
}

export async function closeDevAdminView(): Promise<void> {
  useDevAdminStore.setState({ busy: true })
  try {
    await window.api.devAdminClose?.()
  } finally {
    clearQueryCache()
    useDevAdminStore.setState({ session: null, group: null, busy: false })
  }
}

/** At start: a view left open (app restarted within its 2 hours) comes back, banner included. */
export async function restoreDevAdminView(): Promise<void> {
  const cur = await window.api.devAdminCurrent?.().catch(() => null)
  if (cur) useDevAdminStore.setState({ session: cur.session, group: cur.group })
}
