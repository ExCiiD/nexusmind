import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { MATCHUP_LIMITS, MAX_LEVEL, SKILL_KEYS, canTakeSkill, guideHost, guideUrl, normalizeSkillOrder, skillPriority, type SkillKey } from '@/lib/matchupBoardCore'

const KEY_TONE: Record<SkillKey, string> = { Q: 'bg-series-teal', W: 'bg-series-violet', E: 'bg-series-orange', R: 'bg-series-gold' }

/**
 * « Ordre des sorts » (user 10/12): the spell taken at each level, as in the game's level-up order — four rows (Q W E
 * R), eighteen levels. Levels fill from the left; a choice the game forbids (R before 6, a rank above half the level,
 * a sixth point) is greyed. Clicking an earlier level changes it and keeps what still fits after it.
 */
export function SkillOrderGrid({ value, onChange }: { value: SkillKey[]; onChange: (v: SkillKey[]) => void }) {
  const { t } = useTranslation()
  const prio = skillPriority(value)
  const set = (level: number, key: SkillKey) => {
    const next = [...value]
    next[level - 1] = key
    onChange(normalizeSkillOrder(next.slice(0, Math.max(level, value.length))))
  }
  return (
    <section className="rounded-lg border border-rule bg-surface/50 p-3" data-testid="skill-order">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.skill.title')}</h4>
        {prio.length > 0 && (
          <span className="flex items-center gap-1 text-xs font-bold text-ink-hi" aria-label={t('matchups.skill.priority')}>
            {prio.map((k, i) => <span key={k} className="flex items-center gap-1">{i > 0 && <span className="text-ink-low">›</span>}<span className={cn('rounded px-1.5 text-ground', KEY_TONE[k])}>{k}</span></span>)}
          </span>
        )}
        <span className="text-[11px] text-ink-low">{t('matchups.skill.hint')}</span>
        {value.length > 0 && <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => onChange([])}>{t('matchups.skill.clear')}</Button>}
      </div>
      <div className="grid gap-[3px] [grid-template-columns:20px_repeat(18,minmax(0,1fr))]" role="grid" aria-label={t('matchups.skill.title')}>
        <span />
        {Array.from({ length: MAX_LEVEL }, (_, i) => <span key={i} className="text-center text-[10px] tabular-nums text-ink-low">{i + 1}</span>)}
        {SKILL_KEYS.map((k) => (
          <div key={k} className="contents" role="row">
            <span className="flex items-center justify-center text-xs font-extrabold text-ink-hi">{k}</span>
            {Array.from({ length: MAX_LEVEL }, (_, i) => {
              const level = i + 1
              const on = value[i] === k
              const reachable = level <= value.length + 1
              const allowed = reachable && canTakeSkill(value.slice(0, i), k, level)
              return (
                <button key={i} type="button" role="gridcell" aria-selected={on} disabled={!allowed && !on}
                  title={`${t('matchups.skill.level', { n: level })} · ${k}`} aria-label={`${t('matchups.skill.level', { n: level })} · ${k}`}
                  onClick={() => set(level, k)}
                  className={cn('h-6 rounded-[3px] border text-[10px] font-bold transition-colors',
                    on ? cn('border-transparent text-ground', KEY_TONE[k]) : allowed ? 'border-rule bg-raised/40 text-transparent hover:border-brand hover:text-ink-low' : 'border-transparent bg-rule/30 text-transparent')}>
                  {on ? k : '·'}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

/**
 * « Guides » (user 10/12): links to guides the player follows (Mobafire, u.gg…). Opened in the browser; nothing of the
 * guide is copied into Ascend (their authors' work, their sites' terms). https only, three at most.
 */
export function GuideLinks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const url = guideUrl(draft)
  const add = () => { if (url && !value.includes(url)) onChange([...value, url].slice(0, MATCHUP_LIMITS.guides)); setDraft('') }
  return (
    <section className="rounded-lg border border-rule bg-surface/50 p-3" data-testid="guide-links">
      <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.guides.title')}</h4>
      <p className="mb-2 text-[11px] text-ink-low">{t('matchups.guides.hint')}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((u) => (
          <span key={u} className="flex items-center gap-1 rounded-full border border-rule bg-raised/40 py-0.5 pl-2 pr-1 text-xs">
            <a href={u} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 font-semibold text-link hover:underline">
              <ExternalLink className="h-3 w-3" aria-hidden />{guideHost(u)}
            </a>
            <button type="button" onClick={() => onChange(value.filter((x) => x !== u))} aria-label={t('matchups.remove')} className="rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-3 w-3" /></button>
          </span>
        ))}
        {value.length < MATCHUP_LIMITS.guides && (
          <form className="flex min-w-[240px] flex-1 items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); add() }}>
            <Input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MATCHUP_LIMITS.guideUrl} placeholder="https://www.mobafire.com/…" aria-label={t('matchups.guides.add')} className="h-8 flex-1 text-sm" />
            <Button type="submit" size="sm" variant="outline" disabled={!url}><Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.guides.add')}</Button>
          </form>
        )}
      </div>
    </section>
  )
}
