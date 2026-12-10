import { useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SkillSlider } from './SkillSlider'
import type { FundamentalCategory } from '@/lib/constants/fundamentals'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { ChevronRight, ChevronLeft, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'

interface FundamentalsGridProps {
  scores: Record<string, number>
  onScoreChange: (fundamentalId: string, score: number) => void
  onComplete: () => void
  mode?: 'full' | 'compact'
  /** Réévaluation (audit v2, 07/12): fill the flex column, scroll the fundamentals inside, keep the navigation on screen. */
  fit?: boolean
}

export function FundamentalsGrid({ scores, onScoreChange, onComplete, mode = 'full', fit = false }: FundamentalsGridProps) {
  const { t } = useTranslation()
  const [currentCategoryIdx, setCurrentCategoryIdx] = useState(0)
  const categories = useLocalizedFundamentals()
  const category = categories[currentCategoryIdx]

  const totalFundamentals = categories.reduce((sum, c) => sum + c.fundamentals.length, 0)
  const ratedCount = Object.values(scores).filter((v) => v > 0).length
  const progress = Math.round((ratedCount / totalFundamentals) * 100)

  const isLastCategory = currentCategoryIdx === categories.length - 1
  const canComplete = ratedCount >= totalFundamentals * 0.8

  // fit (Réévaluation, audit v2 07/12 « no empty frame »): every category in one list that fills the panel and scrolls
  // inside; a category button, Précédent and Suivant scroll to it, and the scroll position tells the current one.
  const listRef = useRef<HTMLDivElement>(null)
  const goTo = (idx: number) => {
    setCurrentCategoryIdx(idx)
    if (!fit) return
    const sec = listRef.current?.querySelector<HTMLElement>(`[data-cat="${categories[idx].id}"]`)
    if (sec && listRef.current) listRef.current.scrollTo({ top: sec.offsetTop, behavior: 'smooth' })
  }
  const onListScroll = () => {
    const el = listRef.current
    if (!el) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) { setCurrentCategoryIdx(categories.length - 1); return }
    let idx = 0
    el.querySelectorAll<HTMLElement>('[data-cat]').forEach((sec, i) => { if (sec.offsetTop - el.scrollTop <= 48) idx = i })
    setCurrentCategoryIdx(idx)
  }

  return (
    <div className={fit ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-4'}>
      <div className="flex shrink-0 items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-display font-bold text-hextech-gold-bright">{t('fundamentalsGrid.title')}</h2>
          <p className="text-sm text-hextech-text mt-1">{t('fundamentalsGrid.subtitle')}</p>
        </div>
        <div className="text-right">
          <div className="text-sm text-hextech-text">
            {ratedCount}/{totalFundamentals} {t('fundamentalsGrid.rated')}
          </div>
          <div className="h-2 w-32 rounded-full bg-hextech-elevated mt-1 overflow-hidden">
            <div
              className="h-full bg-hextech-gold transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Audit v2 (07/12): the categories wrap instead of running past the right edge at 1024 (« Milieu / » was cut). */}
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {categories.map((cat, idx) => (
          <button
            key={cat.id}
            type="button"
            aria-pressed={idx === currentCategoryIdx}
            onClick={() => goTo(idx)}
            className={cn(
              'whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
              idx === currentCategoryIdx
                ? 'bg-hextech-gold/20 text-hextech-gold border-hextech-border'
                : 'border-transparent text-hextech-text hover:text-hextech-text-bright hover:bg-hextech-elevated',
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {fit ? (
        <div ref={listRef} onScroll={onListScroll} className="relative min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {categories.map((cat) => (
            <section key={cat.id} data-cat={cat.id} aria-label={cat.label} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-hextech-gold">{cat.label}</h3>
              <CategorySection category={cat} scores={scores} onScoreChange={onScoreChange} compact={mode === 'compact'} fit />
            </section>
          ))}
        </div>
      ) : (
        <CategorySection
          category={category}
          scores={scores}
          onScoreChange={onScoreChange}
          compact={mode === 'compact'}
        />
      )}

      <div className={cn('flex items-center justify-between border-t border-hextech-border-dim', fit ? 'shrink-0 pt-3' : 'pt-4')}>
        <Button
          variant="ghost"
          onClick={() => goTo(Math.max(0, currentCategoryIdx - 1))}
          disabled={currentCategoryIdx === 0}
        >
          <ChevronLeft className="h-4 w-4 mr-1" /> {t('fundamentalsGrid.prev')}
        </Button>

        {isLastCategory ? (
          <Button onClick={onComplete} disabled={!canComplete}>
            <Check className="h-4 w-4 mr-1" /> {t('fundamentalsGrid.complete')}
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() => goTo(Math.min(categories.length - 1, currentCategoryIdx + 1))}
          >
            {t('fundamentalsGrid.next')} <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        )}
      </div>
    </div>
  )
}

function CategorySection({
  category,
  scores,
  onScoreChange,
  compact,
  fit = false,
}: {
  category: FundamentalCategory
  scores: Record<string, number>
  onScoreChange: (id: string, score: number) => void
  compact: boolean
  fit?: boolean
}) {
  return (
    // fit: tighter cards, two columns from 1280 px (an odd last card spans both, no orphan half row).
    <div className={fit ? 'grid gap-3 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2' : 'space-y-4'}>
      {category.fundamentals.map((fundamental) => (
        <Card key={fundamental.id}>
          <CardHeader className={compact ? 'p-4 pb-2' : fit ? 'space-y-1 p-4 pb-1' : undefined}>
            <CardTitle className="text-base">{fundamental.label}</CardTitle>
            {!compact && <CardDescription className={fit ? 'text-[13px] leading-snug' : undefined}>{fundamental.description}</CardDescription>}
          </CardHeader>
          <CardContent className={compact || fit ? 'p-4 pt-0' : undefined}>
            <SkillSlider
              label={fundamental.label}
              description={fundamental.description}
              value={scores[fundamental.id] || 0}
              onChange={(v) => onScoreChange(fundamental.id, v)}
              compact={compact}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
