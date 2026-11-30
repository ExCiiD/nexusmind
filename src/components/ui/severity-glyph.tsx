import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { SEVERITY, type SeverityLevel } from '@/lib/severity'

/** The severity glyph (`??` `?` `?!` `·` `○` `!`): bold, in its data colour, the word in the tooltip and for screen readers. */
export function SeverityGlyph({ level, className, size = 16 }: { level: SeverityLevel; className?: string; size?: number }) {
  const { t } = useTranslation()
  const def = SEVERITY[level]
  const word = t(`severity.${level}`)
  return (
    <span title={word} className={cn('inline-block text-center font-bold leading-none tabular-nums', className)} style={{ color: def.color, fontSize: size, minWidth: size * 1.5 }}>
      <span aria-hidden>{def.glyph}</span>
      <span className="sr-only">{word}</span>
    </span>
  )
}
