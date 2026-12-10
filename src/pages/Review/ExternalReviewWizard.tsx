import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { ExternalReviewModeStep } from './wizard/ExternalReviewModeStep'
import { ExternalReviewCustomStep } from './wizard/ExternalReviewCustomStep'
import { ExternalReviewPlayerStep } from './wizard/ExternalReviewPlayerStep'
import { ExternalReviewGamesStep } from './wizard/ExternalReviewGamesStep'
import { ExternalReviewYoutubeStep } from './wizard/ExternalReviewYoutubeStep'
import { parseYouTubeUrl } from '@/lib/youtubeEmbed'
import { ArrowLeft } from 'lucide-react'

export type WizardMode = 'select' | 'custom' | 'youtube' | 'player-input' | 'player-games'

export interface WizardState {
  title: string
  objectiveIds: string[]
  selectedKpiIds: string[]
  wantsObjective: boolean
  gameName: string
  tagLine: string
  region: string
  fetchedGames: any[]
  selectedGame: any | null
  playerName: string
  /** 07/12: « Vidéo YouTube » — the link the review is about (kept when a Riot game is linked too). */
  youtubeUrl: string
}

interface Props {
  open: boolean
  onClose: () => void
}

export function ExternalReviewWizard({ open, onClose }: Props) {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { toast } = useToast()

  const [mode, setMode] = useState<WizardMode>('select')
  const [creating, setCreating] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [fetchedCount, setFetchedCount] = useState(10)
  const [state, setState] = useState<WizardState>({
    title: '',
    objectiveIds: [],
    selectedKpiIds: [],
    wantsObjective: false,
    gameName: '',
    tagLine: '',
    region: 'EUW1',
    fetchedGames: [],
    selectedGame: null,
    playerName: '',
    youtubeUrl: '',
  })

  const patch = (partial: Partial<WizardState>) =>
    setState((prev) => ({ ...prev, ...partial }))

  const handleLoadMore = async () => {
    const nextCount = fetchedCount + 10
    setLoadingMore(true)
    try {
      const games = await window.api.fetchExternalPlayerHistory(
        state.gameName.trim(),
        state.tagLine.trim(),
        state.region,
        nextCount,
      )
      patch({ fetchedGames: games })
      setFetchedCount(nextCount)
    } catch { /* ignore */ } finally {
      setLoadingMore(false)
    }
  }

  const handleClose = () => {
    onClose()
    // Reset after close animation
    setTimeout(() => {
      setMode('select')
      setFetchedCount(10)
      setState({
        title: '',
        objectiveIds: [],
        selectedKpiIds: [],
        wantsObjective: false,
        gameName: '',
        tagLine: '',
        region: 'EUW1',
        fetchedGames: [],
        selectedGame: null,
        playerName: '',
        youtubeUrl: '',
      })
    }, 300)
  }

  const handleCreate = async (overrides?: Partial<WizardState>) => {
    const merged = { ...state, ...overrides }
    const isExternal = mode === 'player-games'
    const youtubeUrl = parseYouTubeUrl(merged.youtubeUrl) ? merged.youtubeUrl.trim() : undefined

    const title = isExternal && merged.selectedGame
      ? `${merged.selectedGame.champion} — ${merged.playerName}`
      : merged.title.trim()

    if (!title) {
      toast({ title: t('externalReview.wizard.needTitle'), variant: 'destructive' })
      return
    }

    setCreating(true)
    try {
      const review = await window.api.createExternalReview({
        title,
        objectiveId: merged.objectiveIds[0] ?? undefined,
        objectiveIds: JSON.stringify(merged.objectiveIds),
        selectedKpiIds: JSON.stringify(merged.selectedKpiIds),
        playerName: isExternal ? merged.playerName : undefined,
        matchData: isExternal && merged.selectedGame
          ? JSON.stringify(merged.selectedGame)
          : undefined,
        youtubeUrl,
      })
      handleClose()
      navigate(`/external-review/${review.id}`)
    } catch (err: any) {
      toast({ title: t('externalReview.wizard.createFailed'), description: err.message, variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  const canGoBack = mode !== 'select'

  const handleBack = () => {
    if (mode === 'custom') setMode('select')
    else if (mode === 'youtube') setMode('select')
    else if (mode === 'player-input') setMode(state.youtubeUrl ? 'youtube' : 'select')
    else if (mode === 'player-games') setMode('player-input')
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="max-w-lg w-full">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {canGoBack && (
              <button type="button" onClick={handleBack} aria-label={t('externalReview.wizard.back')} className="text-hextech-text-dim hover:text-hextech-text mr-1 transition-colors">
                <ArrowLeft className="h-4 w-4" aria-hidden />
              </button>
            )}
            {t('externalReview.wizard.title')}
          </DialogTitle>
          {/* 07/12 (audit v2: Radix « Missing Description »): read by screen readers, not shown. */}
          <DialogDescription className="sr-only">{t('externalReview.wizard.description')}</DialogDescription>
        </DialogHeader>

        {mode === 'select' && (
          <ExternalReviewModeStep
            onCustom={() => { patch({ youtubeUrl: '' }); setMode('custom') }}
            onYoutube={() => setMode('youtube')}
            onExternal={() => { patch({ youtubeUrl: '' }); setMode('player-input') }}
          />
        )}

        {mode === 'custom' && (
          <ExternalReviewCustomStep
            state={state}
            onChange={patch}
            creating={creating}
            onCreate={handleCreate}
          />
        )}

        {mode === 'youtube' && (
          <ExternalReviewYoutubeStep
            state={state}
            onChange={patch}
            creating={creating}
            onCreate={handleCreate}
            onLinkGame={() => setMode('player-input')}
          />
        )}

        {mode === 'player-input' && (
          <ExternalReviewPlayerStep
            state={state}
            onChange={patch}
            onGames={(games, playerName) => {
              patch({ fetchedGames: games, playerName })
              setFetchedCount(10)
              setMode('player-games')
            }}
          />
        )}

        {mode === 'player-games' && (
          <ExternalReviewGamesStep
            state={state}
            onChange={patch}
            creating={creating}
            onCreate={handleCreate}
            onLoadMore={handleLoadMore}
            loadingMore={loadingMore}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
