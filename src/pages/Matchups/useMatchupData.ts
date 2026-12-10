import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DDRAGON_BASE, getDdragonVersion } from '@/lib/ddragon'
import { parseRunesReforged, type MatchupRow, type RunePageRow, type RuneStyle } from '@/lib/matchupBoardCore'

/** « Fiches matchup »: the rune tree of the current patch (Data Dragon runesReforged, in the UI's language), one request per launch and language. */
const trees = new Map<string, Promise<RuneStyle[]>>()
function loadTree(lang: 'fr' | 'en'): Promise<RuneStyle[]> {
  let p = trees.get(lang)
  if (!p) {
    p = getDdragonVersion()
      .then((v) => fetch(`${DDRAGON_BASE}/cdn/${v}/data/${lang === 'fr' ? 'fr_FR' : 'en_US'}/runesReforged.json`))
      .then((r) => r.json())
      .then(parseRunesReforged)
      .catch(() => { trees.delete(lang); return [] })
    trees.set(lang, p)
  }
  return p
}

export function useRuneTree(): RuneStyle[] {
  const { i18n } = useTranslation()
  const lang = i18n.language?.startsWith('fr') ? 'fr' : 'en'
  const [styles, setStyles] = useState<RuneStyle[]>([])
  useEffect(() => {
    let alive = true
    void loadTree(lang).then((s) => { if (alive) setStyles(s) })
    return () => { alive = false }
  }, [lang])
  return styles
}

/** The player's boards and rune pages (desktop: the local database, synced). */
export function useMatchupData() {
  const [rows, setRows] = useState<MatchupRow[]>([])
  const [pages, setPages] = useState<RunePageRow[]>([])
  const [loading, setLoading] = useState(true)
  const available = typeof window.api?.matchupsList === 'function'
  const reload = useCallback(async () => {
    if (!available) { setLoading(false); return }
    const r = await window.api.matchupsList().catch(() => null)
    if (r) { setRows(r.rows); setPages(r.pages) }
    setLoading(false)
  }, [available])
  useEffect(() => { void reload() }, [reload])
  return { rows, pages, loading, available, reload, setRows, setPages }
}
