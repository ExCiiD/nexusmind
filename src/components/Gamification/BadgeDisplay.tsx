import { cn } from '@/lib/utils'
import {
  Trophy,
  Flame,
  Target,
  TrendingUp,
  Star,
  Shield,
  Zap,
  Crown,
  GraduationCap,
  type LucideIcon,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from '@/components/ui/tooltip'
import { useTranslation } from 'react-i18next'
import { LineArt, type MedalArtId } from '@/components/art/LineArt'

export interface BadgeDef {
  id: string
  icon: LucideIcon
  color: string
  /** 06/12 (second Midjourney batch): the medallion drawn for it, by category. */
  medal: MedalArtId
}

export const BADGES: BadgeDef[] = [
  { id: 'first_review', icon: Star, color: 'text-hextech-gold', medal: 'medal-vision' },
  { id: 'streak_3', icon: Flame, color: 'text-orange-400', medal: 'medal-serie' },
  { id: 'streak_7', icon: Flame, color: 'text-hextech-gold', medal: 'medal-serie' },
  { id: 'streak_30', icon: Crown, color: 'text-hextech-gold-bright', medal: 'medal-serie' },
  { id: 'objective_5', icon: Target, color: 'text-hextech-cyan', medal: 'medal-precision' },
  { id: 'objective_25', icon: Shield, color: 'text-hextech-teal', medal: 'medal-precision' },
  { id: 'improvement_1', icon: TrendingUp, color: 'text-hextech-green', medal: 'medal-combat' },
  { id: 'sessions_10', icon: Zap, color: 'text-hextech-cyan', medal: 'medal-regularite' },
  { id: 'sessions_50', icon: Trophy, color: 'text-hextech-gold', medal: 'medal-regularite' },
  { id: 'rank_up', icon: TrendingUp, color: 'text-hextech-gold-bright', medal: 'medal-couronne' },
  { id: 'fundamental_graduated', icon: GraduationCap, color: 'text-hextech-green', medal: 'medal-defense' },
]

interface BadgeDisplayProps {
  unlockedBadgeIds: string[]
  compact?: boolean
  /**
   * Audit v2 (07/12), Statistiques › Succès: fill the card's height, the medallions spread over balanced rows (4 · 4 · 3,
   * the last row centred: no orphan) and sized with the screen.
   */
  fill?: boolean
}

export function BadgeDisplay({ unlockedBadgeIds, compact, fill }: BadgeDisplayProps) {
  const { t } = useTranslation()

  return (
    <div className={cn(compact ? 'flex flex-wrap gap-2' : fill ? 'flex h-full flex-wrap content-around justify-center gap-y-4' : 'grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-4')}>
      <TooltipProvider>
        {BADGES.map((badge) => {
          const unlocked = unlockedBadgeIds.includes(badge.id)
          return (
            <Tooltip key={badge.id}>
              <TooltipTrigger asChild>
                <div data-badge={badge.id} data-unlocked={unlocked || undefined}
                  className={cn('flex flex-col items-center gap-1.5 rounded-md text-center', fill && 'basis-1/3 sm:basis-1/4')}>
                  <LineArt id={badge.medal} size={compact ? 32 : fill ? 'clamp(64px, 9vh, 104px)' : 64} locked={!unlocked} label={t(`gamification.badges.${badge.id}`)} />
                  {!compact && <span className={cn('line-clamp-2', fill ? 'text-[13px]' : 'text-xs', unlocked ? 'text-ink' : 'text-ink-low')}>{t(`gamification.badges.${badge.id}`)}</span>}
                  {fill && <span className="max-w-[15rem] text-xs leading-snug text-ink-low">{t(`gamification.badges.${badge.id}_desc`)}</span>}
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-semibold">{t(`gamification.badges.${badge.id}`)}</p>
                <p className="text-xs text-hextech-text">{t(`gamification.badges.${badge.id}_desc`)}</p>
                {!unlocked && <p className="text-xs text-hextech-text-dim mt-1">{t('gamification.badges.locked')}</p>}
              </TooltipContent>
            </Tooltip>
          )
        })}
      </TooltipProvider>
    </div>
  )
}
