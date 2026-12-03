/** Lot 21: the series and their detail (local database, desktop), read again after a change. */
import { useCallback, useEffect, useState } from 'react'
import type { ExternalSeriesSummary, ExternalSeriesView } from '@/lib/externalRofl'
import { extApi } from './externalUi'

/** The series, newest first, each with its detail (the list shows the teams, the score and the patch). */
export function useSeriesList() {
  const [state, setState] = useState<{ list: ExternalSeriesSummary[] | null; views: Record<string, ExternalSeriesView>; failed: boolean }>({ list: null, views: {}, failed: false })
  const load = useCallback(async () => {
    const a = extApi()
    if (!a.externalList || !a.externalGet) { setState({ list: [], views: {}, failed: false }); return }
    try {
      const list = [...(await a.externalList())].sort((x, y) => y.createdAt.localeCompare(x.createdAt))
      const views: Record<string, ExternalSeriesView> = {}
      await Promise.all(list.slice(0, 60).map(async (s) => { const v = await a.externalGet!(s.id).catch(() => null); if (v) views[s.id] = v }))
      setState({ list, views, failed: false })
    } catch {
      setState({ list: [], views: {}, failed: true })
    }
  }, [])
  useEffect(() => { void load() }, [load])
  return { ...state, reload: load }
}

export function useSeries(id: string | null) {
  const [state, setState] = useState<{ id: string | null; view: ExternalSeriesView | null; loaded: boolean }>({ id: null, view: null, loaded: false })
  const load = useCallback(async () => {
    const get = extApi().externalGet
    if (!id || !get) { setState({ id, view: null, loaded: true }); return }
    const view = await get(id).catch(() => null)
    setState({ id, view, loaded: true })
  }, [id])
  useEffect(() => { void load() }, [load])
  const ready = state.id === id && state.loaded
  return { view: ready ? state.view : null, loading: !ready, reload: load, setView: (v: ExternalSeriesView) => setState({ id, view: v, loaded: true }) }
}
