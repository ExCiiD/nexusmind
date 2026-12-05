import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AnnotatedLine } from '@/components/ui/annotated-line'
import { useNavigate } from 'react-router-dom'
import { GoldCurve } from '@/components/ui/gold-curve'
import { useMomentRows } from '@/hooks/useGameMoments'
import { formatGold } from '@/lib/momentView'
import { CAUSES, causeOfKey, readCause, writeCause, type Cause } from '@/lib/momentQualification'
import { cn } from '@/lib/utils'

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

/**
 * The moments of a game to qualify (mock-up 15): each annotated line, « C'était quoi ? » with four causes under the
 * selected one, keys 1 to 4. Arrow keys move between moments. Reports how many are left (« 2 moments restent à qualifier »).
 */
/**
 * 05/12 (user: « les moments à qualifier doivent se faire à côté du replay, ça ne doit pas le remplacer »): `onSelect`
 * (the Review's right panel) moves the video to the moment opened; `compact` drops the title row (the panel's tab says it).
 */
export function MomentsQualify({ gameId, onRemaining, onSelect, compact = false }: { gameId: string; onRemaining?: (n: number) => void; onSelect?: (gameSec: number) => void; compact?: boolean }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { rows, block } = useMomentRows(gameId, t)
  // Mistakes are qualified; good moments and missed opportunities are shown, not asked about.
  const data = rows.slice().sort((a, b) => a.tSec - b.tSec)
  const askable = data.filter((m) => m.mistakeId)
  const [causes, setCauses] = useState<Record<string, Cause | null>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const root = useRef<HTMLElement>(null)
  const dataKey = askable.map((m) => m.key).join('|')

  useEffect(() => {
    setCauses(Object.fromEntries(askable.map((m) => [m.key, readCause(m.key)])))
    setSelected((cur) => cur ?? askable.find((m) => !readCause(m.key))?.key ?? askable[0]?.key ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids of the askable moments
  }, [dataKey])

  const remaining = askable.filter((m) => !causes[m.key]).length
  useEffect(() => { if (data.length > 0) onRemaining?.(remaining) }, [data.length, remaining, onRemaining])
  const open = (key: string, tSec: number) => { setSelected(key); onSelect?.(tSec) }

  const choose = useCallback((id: string, cause: Cause) => {
    setCauses((c) => { const next = c[id] === cause ? null : cause; writeCause(id, next); return { ...c, [id]: next } })
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    if (askable.length === 0 || !selected || (e.target as HTMLElement).closest('input, textarea, select')) return
    const cause = causeOfKey(e.key)
    if (cause) { e.preventDefault(); choose(selected, cause); return }
    const i = askable.findIndex((m) => m.key === selected)
    if (e.key === 'ArrowDown' && i < askable.length - 1) { e.preventDefault(); setSelected(askable[i + 1].key) }
    if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); setSelected(askable[i - 1].key) }
  }

  if (data.length === 0) return null
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the keys 1-4 and arrows act on the moment buttons inside this group
    <section ref={root} aria-label={t('review.qualify.title')} onKeyDown={onKey} className="space-y-1">
      {compact ? (
        <p className="text-xs text-ink-low">{t('review.qualify.panelHint')}</p>
      ) : (
        <div className="flex items-baseline justify-between">
          <h2 className="t-section">{t('review.qualify.title')}</h2>
          <span className="text-xs text-ink-low">{t('review.qualify.keys')}</span>
        </div>
      )}
      {/* 05/12: the curve's points open their moment and move the video there (Laning phase analysis). */}
      {block && <GoldCurve curve={block.goldCurve} markers={data.map((m) => ({ tSec: m.tSec, level: m.level, label: m.label }))} className="mb-2"
        selected={selected ? data.findIndex((m) => m.key === selected) : null}
        onMarker={(i) => { const m = data[i]; if (m.mistakeId) open(m.key, m.tSec); else onSelect?.(m.tSec) }} />}
      <ul className="border-t border-rule">
        {data.map((m) => {
          const on = selected === m.key
          const cause = causes[m.key]
          const asks = !!m.mistakeId
          return (
            <li key={m.key} className={cn('border-b border-rule', on && asks && 'bg-raised')}>
              <AnnotatedLine time={clock(m.tSec)} level={m.level} fact={m.label} onOpen={asks ? () => open(m.key, m.tSec) : onSelect ? () => onSelect(m.tSec) : undefined} selected={on && asks}
                consequence={<span className="flex items-center gap-4">
                  {m.gold != null && m.gold !== 0 && <span className={m.gold > 0 ? 'text-win' : undefined}>{formatGold(m.gold)}</span>}
                  {asks && (cause ? <span className="text-ink">{t(`review.qualify.cause.${cause}`)}</span> : <span className="text-grave">{t('review.qualify.toQualify')}</span>)}
                </span>}
                action={m.clip ? <button type="button" onClick={() => navigate(m.clip as string)} className="text-[13px] font-medium text-ink hover:text-ink-hi hover:underline">{t('moments.clip')}</button> : undefined} />
              {on && asks && (
                <div className={cn('px-2 pb-3', compact ? 'pl-2' : 'pl-[4.5rem]')}>
                  <p className="mb-1.5 text-xs text-ink-low">{t('review.qualify.what')}</p>
                  <div role="group" aria-label={t('review.qualify.what')} className="flex flex-wrap gap-2">
                    {CAUSES.map((c, i) => (
                      <button key={c} type="button" aria-pressed={cause === c} onClick={() => choose(m.key, c)}
                        className={cn('h-8 rounded-md border px-3 text-[13px] font-medium transition-colors duration-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                          cause === c ? 'border-brand bg-raised text-ink-hi' : 'border-rule-strong text-ink hover:bg-raised')}>
                        <span className="mr-1.5 text-ink-low">{i + 1}</span>{t(`review.qualify.cause.${c}`)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="pt-1 text-sm text-ink-low" aria-live="polite">{remaining > 0 ? t('review.qualify.remaining', { count: remaining }) : t('review.qualify.done')}</p>
    </section>
  )
}
