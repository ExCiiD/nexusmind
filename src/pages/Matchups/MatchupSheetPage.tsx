import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAllChampions } from '@/hooks/useAllChampions'
import { isChampionKey, isLane } from '@/lib/matchupBoardCore'
import { championItemClass } from '@/lib/matchupIconsCore'
import { MatchupEditor } from './MatchupEditor'
import { useRuneIndex } from './RuneBits'
import { useMatchupData, useRuneTree } from './useMatchupData'

/** Where « Retour » goes: an in-app path only (no scheme, no //host), else the board. */
const safeBack = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') && v.length <= 300 ? v : null)

/**
 * « Fiches matchup » · one matchup sheet as a page (Chief 10/12): /matchups/sheet?c=Jax&l=top&o=Aatrox[&back=/review?…].
 * Opened from a board tile, « Ajouter un matchup », or the review's « Remplir maintenant » (back = the review).
 */
export function MatchupSheetPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const champion = params.get('c'), lane = params.get('l'), opponent = params.get('o')
  const back = safeBack(params.get('back'))
  const { champions } = useAllChampions()
  const styles = useRuneTree()
  const index = useRuneIndex(styles)
  const { rows, pages, loading, available, reload, setRows } = useMatchupData()
  const nameOf = useMemo(() => { const m = new Map(champions.map((c) => [c.key, c.name])); return (k: string) => m.get(k) ?? k }, [champions])

  if (!available) return <p className="text-sm text-ink-low">{t('matchups.desktopOnly')}</p>
  if (!isChampionKey(champion) || !isLane(lane) || !isChampionKey(opponent)) {
    return <p className="text-sm text-ink-low" role="alert">{t('matchups.sheet.bad')}</p>
  }
  if (loading) return <Loader2 className="m-4 h-5 w-5 animate-spin text-brand" />
  const row = rows.find((r) => r.champion === champion && r.lane === lane && r.opponent === opponent) ?? null
  const close = () => {
    // The board opens on this sheet's champion and lane when it is where the player goes back to.
    try { localStorage.setItem('ascend:matchups:last', JSON.stringify({ champion, lane })) } catch { /* private mode */ }
    navigate(back ?? '/matchups')
  }
  return (
    <MatchupEditor champion={champion} lane={lane} opponent={opponent} championName={nameOf(champion)} opponentName={nameOf(opponent)}
      row={row} rows={rows} itemClass={championItemClass(champions.find((x) => x.key === champion)?.tags ?? [], lane)} pages={pages} styles={styles} index={index}
      backLabel={back && !back.startsWith('/matchups') ? t('matchups.sheet.backReview') : t('matchups.sheet.backBoard')}
      onClose={close}
      onSaved={(r) => setRows((list) => [r, ...list.filter((x) => x.id !== r.id)])}
      onDeleted={(id) => setRows((list) => list.filter((x) => x.id !== id))}
      onPagesChange={() => void reload()} />
  )
}

/** The sheet's address (board tiles, the review's offer). */
export const sheetPath = (champion: string, lane: string, opponent: string, back?: string) =>
  `/matchups/sheet?${new URLSearchParams({ c: champion, l: lane, o: opponent, ...(back ? { back } : {}) }).toString()}`
