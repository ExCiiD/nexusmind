import { useCachedQuery } from '@/hooks/useCachedQuery'
import type { GameMomentsBlock } from '@/lib/microReview/gameMoments'
import { clipHref, levelOfMoment } from '@/lib/momentView'
import { severityLevelOf } from '@/lib/severity'

/**
 * The moments of a game with their gold swing, the gold-lead curve and the clip positions (docs/contracts/
 * refonte-v2-data.md § Or). Desktop only; `data` is null when the game has no timeline (or on the web).
 */
export function useGameMoments(gameId: string | null | undefined) {
  return useCachedQuery<GameMomentsBlock | null>(gameId ? `games:moments-gold:${gameId}` : null, async () => {
    const api = window.api as unknown as { getGameMoments?: (id: string) => Promise<GameMomentsBlock | null> }
    return api.getGameMoments ? await api.getGameMoments(gameId!) : null
  })
}

export interface MomentRow {
  key: string
  tSec: number
  kind: 'mistake' | 'good' | 'missed'
  level: ReturnType<typeof levelOfMoment>
  /** Signed gold (− mistake, + good, 0 missed); null when the moment comes from the plain mistake list (cost unknown). */
  gold: number | null
  label: string
  clip: string | null
  weight2: boolean
  /** A mistake id (qualification, replay) when the moment is one. */
  mistakeId: string | null
}

/** A mistake tag's label in the app's language (built-ins translated, custom tags keep theirs); never the raw slug. */
function tagText(t: (k: string, o?: { defaultValue?: string }) => string, slug: string | null | undefined, fallback?: string | null): string {
  if (!slug) return fallback ?? t('microReview.tag.unnamed', { defaultValue: 'Unnamed mistake' })
  const tr = t(`microReview.tag.${slug}`, { defaultValue: '' })
  return tr || (fallback && fallback !== slug ? fallback : t('microReview.tag.unnamed', { defaultValue: 'Unnamed mistake' }))
}

/**
 * The rows of a game's moments for the v2 screens: the gold block joined with the mistakes' labels. Without the block
 * (web, or no timeline) it falls back to the mistake list, with an unknown gold, so every screen keeps its moments.
 */
export function useMomentRows(gameId: string | null | undefined, t: (k: string, o?: { defaultValue?: string }) => string) {
  const block = useGameMoments(gameId)
  const mistakes = useCachedQuery<Array<{ id: string; tSec: number; severity: number; label: string; slug: string }>>(gameId ? `games:moments-list:${gameId}` : null, async () =>
    (await window.api.listMistakesByGame(gameId!)).map((m) => ({ id: m.id, tSec: m.gameTimeSec, severity: m.severity, label: m.tag.label, slug: m.tag.slug })))
  const labels = new Map((mistakes.data ?? []).map((m) => [m.id, tagText(t, m.slug, m.label)]))
  const loading = block.data === undefined || mistakes.data === undefined
  const rows: MomentRow[] = block.data
    ? block.data.moments.map((m) => ({
      key: m.key, tSec: m.tSec, kind: m.kind, level: levelOfMoment(m), gold: m.gold, weight2: m.weight === 2, clip: clipHref(m),
      label: m.kind === 'mistake' ? labels.get(m.key) ?? tagText(t, m.tagSlug, null) : t(`moments.tag.${m.tagSlug}`),
      mistakeId: m.kind === 'mistake' ? m.key : null,
    }))
    : (mistakes.data ?? []).map((m) => ({ key: m.id, tSec: m.tSec, kind: 'mistake' as const, level: severityLevelOf(m.severity), gold: null, label: tagText(t, m.slug, m.label), clip: null, weight2: false, mistakeId: m.id }))
  return { rows, block: block.data ?? null, loading }
}
