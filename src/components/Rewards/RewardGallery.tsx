import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import { filterCards, isSub, placeLabel, sortCards, type KindFilter, type RewardCardData, type RewardFilter } from '@/lib/rewardCard'
import { RewardCard, Sheen, keyTilt, rewardSilhouette, useReducedMotion, TiltReward } from './RewardCard'

/** Columns by window width (the cards keep the page from scrolling at 1024, 1440 and 1920). */
export function useColumns(narrow: number, mid: number, wide: number): number {
  const read = () => (typeof window === 'undefined' ? mid : window.innerWidth < 1280 ? narrow : window.innerWidth < 1700 ? mid : wide)
  const [n, setN] = useState(read)
  useEffect(() => {
    const on = () => setN(read())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the breakpoints are constant per caller
  }, [])
  return n
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ id: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex overflow-hidden rounded-md border border-rule" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cn('px-3 py-1.5 text-xs font-semibold', value === o.id ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>{o.label}</button>
      ))}
    </div>
  )
}

/**
 * Lot 26 · the Palmarès grid (DECISIONS 04/12): the filters (place, series, team), at most `rows` × `cols` small cards a
 * page between ‹ › arrows (hidden with a single page); a card grows on hover (the room's tilt and sheen), a click puts it
 * in focus (RewardFocus: enlarged in the centre, everything else blurred; Escape or a click outside closes it).
 */
export function RewardGallery({ cards, group, cols = 3, rows = 2, teams, extra, empty }: {
  cards: RewardCardData[]
  group?: Pick<Group, 'logoUrl'> | null
  cols?: number
  rows?: number
  /** A player's room: the team filter. */
  teams?: string[]
  /** Right of the filters (totals). */
  extra?: React.ReactNode
  empty: string
}) {
  const { t } = useTranslation()
  const [f, setF] = useState<RewardFilter>('all')
  const [k, setK] = useState<KindFilter>('all')
  const [team, setTeam] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<RewardCardData | null>(null)
  const shown = useMemo(() => sortCards(filterCards(cards, f, k, team)), [cards, f, k, team])
  const per = cols * rows
  const pages = Math.max(1, Math.ceil(shown.length / per))
  useEffect(() => { setPage(0) }, [f, k, team, per])
  const slice = shown.slice(page * per, page * per + per)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="reward-gallery">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={f} onChange={setF} label={t('rewards.filter.place')} options={(['all', 'first', 'podium', 'tops'] as const).map((id) => ({ id, label: t(`rewards.filter.${id}`) }))} />
        <Segmented value={k} onChange={setK} label={t('rewards.filter.kind')} options={(['all', 'regular', 'oneshot'] as const).map((id) => ({ id, label: id === 'all' ? t('rewards.filter.bothKinds') : t(`tournament.kind.${id}`) }))} />
        {teams && teams.length > 1 && (
          <Segmented value={team ?? ''} onChange={(v) => setTeam(v || null)} label={t('rewards.filter.team')}
            options={[{ id: '', label: t('rewards.filter.allTeams') }, ...teams.map((x) => ({ id: x, label: x }))]} />
        )}
        {extra && <div className="ml-auto flex items-center gap-3">{extra}</div>}
      </div>
      {slice.length === 0 ? <p className="text-sm text-ink-low">{empty}</p> : (
        <div className="flex items-center justify-center gap-4">
          {pages > 1 && <PageArrow dir={-1} disabled={page === 0} label={t('rewards.prev')} onClick={() => setPage((p) => Math.max(0, p - 1))} />}
          {/* The card's width from the window's height: two rows always fit, with room for the hover's growth. */}
          <ul className="grid gap-x-5 gap-y-4 py-2" style={{ gridTemplateColumns: `repeat(${cols}, var(--pal-card))`, ['--pal-card' as string]: 'clamp(112px, calc((94vh - 250px) / 2 / 1.75), 132px)' }}>
            {slice.map((c) => (
              <li key={c.key} className="relative hover:z-10 focus-within:z-10">
                <TiltReward onOpen={() => setOpen(c)} glow={c.color} mask={rewardSilhouette(c)} zoom={1.14}
                  label={t('rewards.open', { place: placeLabel(c, t), name: c.tournamentName })}>
                  <RewardCard data={c} group={group} uid={c.key.replace(/[^a-z0-9]/gi, '')} />
                </TiltReward>
              </li>
            ))}
          </ul>
          {pages > 1 && <PageArrow dir={1} disabled={page >= pages - 1} label={t('rewards.next')} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} />}
        </div>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 text-[11px] text-ink-low">
        <p>{t('rewards.declared')}</p>
        {pages > 1 && <span className="tabular-nums" aria-live="polite">{t('rewards.page', { n: page + 1, total: pages })}</span>}
      </div>
      <RewardFocus data={open} group={group} onClose={() => setOpen(null)} teamLogoUrl={group?.logoUrl ?? null} />
    </div>
  )
}

function PageArrow({ dir, disabled, label, onClick }: { dir: 1 | -1; disabled: boolean; label: string; onClick: () => void }) {
  const Icon = dir < 0 ? ChevronLeft : ChevronRight
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-rule text-ink hover:border-brand/60 hover:text-ink-hi disabled:opacity-30 disabled:hover:border-rule disabled:hover:text-ink">
      <Icon className="h-5 w-5" />
    </button>
  )
}

/**
 * A card in focus (the Palmarès, DECISIONS 04/12): enlarged in the centre, everything behind it blurred; it tilts and turns
 * over like the enlarged card. Escape or a click outside closes it.
 */
export function RewardFocus({ data, group, onClose, teamLogoUrl = null }: { data: RewardCardData | null; group?: Pick<Group, 'logoUrl'> | null; onClose: () => void; teamLogoUrl?: string | null }) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  if (!data) return null
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn('fixed inset-0 z-50 bg-black/45 backdrop-blur-md', !reduced && 'data-[state=open]:animate-in data-[state=open]:fade-in-0')} />
        <DialogPrimitive.Content aria-modal="true" data-testid="reward-focus"
          className={cn('fixed left-1/2 top-1/2 z-50 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 outline-none', !reduced && 'duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-90')}>
          <InspectCard data={data} group={group} teamLogoUrl={teamLogoUrl} width="w-[min(340px,calc((100vh-150px)*0.571))]" />
          <div className="text-center">
            <DialogPrimitive.Title className="font-condensed text-xl font-extrabold uppercase leading-tight text-ink-hi">{placeLabel(data, t)} · {data.tournamentName}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-[11px] text-ink-low">{t('rewards.focusHint')}</DialogPrimitive.Description>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

/** The enlarged card itself: it tilts with the mouse and the arrows (0 resets) and turns over (click, Enter, Space). */
function InspectCard({ data, group, teamLogoUrl, width }: { data: RewardCardData; group?: Pick<Group, 'logoUrl'> | null; teamLogoUrl: string | null; width: string }) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const [p, setP] = useState({ x: 0.5, y: 0.5 })
  const [face, setFace] = useState<'front' | 'back'>('front')
  useEffect(() => { setP({ x: 0.5, y: 0.5 }); setFace('front') }, [data])
  const tilt = reduced ? undefined : `perspective(1100px) rotateX(${(0.5 - p.y) * 22}deg) rotateY(${(p.x - 0.5) * 22}deg)`
  return (
    <button
      type="button"
      aria-label={t(face === 'front' ? 'rewards.showBack' : 'rewards.showFront')}
      aria-pressed={face === 'back'}
      onClick={() => setFace((f) => (f === 'front' ? 'back' : 'front'))}
      onKeyDown={(e) => { const n = keyTilt(e, p); if (n) { e.preventDefault(); setP(n) } }}
      onPointerMove={(e) => { if (reduced) return; const r = e.currentTarget.getBoundingClientRect(); setP({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }) }}
      onPointerLeave={() => setP({ x: 0.5, y: 0.5 })}
      className={cn('relative mx-auto block rounded-[12px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', width)}
      style={{ transform: tilt, transition: reduced ? undefined : 'transform 80ms ease-out', filter: `drop-shadow(0 0 22px color-mix(in srgb, ${data.color} 45%, transparent))` }}
    >
      {/* Both faces in 3D (reduced motion: the face just changes). */}
      <span className="relative block [transform-style:preserve-3d]" style={{ transform: !reduced && face === 'back' ? 'rotateY(180deg)' : undefined, transition: reduced ? undefined : 'transform 450ms cubic-bezier(.2,.7,.2,1)' }}>
        <span className="block [backface-visibility:hidden]" style={{ visibility: face === 'back' ? 'hidden' : 'visible', transition: reduced ? undefined : 'visibility 0s linear 225ms' }}>
          <RewardCard data={data} group={group} uid={`big${data.key.replace(/[^a-z0-9]/gi, '')}`} face="front" />
        </span>
        <span className="absolute inset-0 block [backface-visibility:hidden]" style={{ transform: reduced ? undefined : 'rotateY(180deg)', visibility: face === 'front' ? 'hidden' : 'visible', transition: reduced ? undefined : 'visibility 0s linear 225ms' }}>
          <RewardCard data={data} group={group} uid={`bigb${data.key.replace(/[^a-z0-9]/gi, '')}`} face="back" teamLogoUrl={teamLogoUrl} />
        </span>
      </span>
      {!reduced && <Sheen x={p.x} y={p.y} strength={0.8} mask={rewardSilhouette(data, face)} />}
    </button>
  )
}

/**
 * The enlarged card (click): it tilts with the mouse and with the arrows (0 resets), the reflection and the sheen follow.
 * With reduced motion: still. Beside it, what the card means.
 */
export function RewardInspect({ data, group, onClose, teamLogoUrl = null }: { data: RewardCardData | null; group?: Pick<Group, 'logoUrl'> | null; onClose: () => void; teamLogoUrl?: string | null }) {
  const { t, i18n } = useTranslation()
  const reduced = useReducedMotion()
  if (!data) return null
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[94vh] w-[95vw] max-w-[760px] overflow-y-auto p-5" data-testid="reward-inspect">
        <div className="grid items-center gap-5 sm:grid-cols-[minmax(0,320px)_1fr]">
          <InspectCard data={data} group={group} teamLogoUrl={teamLogoUrl} width="w-[min(320px,calc((94vh-120px)*0.66))]" />
          <div className="space-y-2">
            <DialogTitle className="font-condensed text-3xl font-extrabold uppercase leading-none text-ink-hi">{placeLabel(data, t)}</DialogTitle>
            <p className="text-lg font-semibold text-ink-hi">{data.tournamentName}</p>
            <ul className="space-y-1 text-sm text-ink">
              <li>{t(`tournament.kind.${data.kind}`)} · {new Date(`${data.finishedOn}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' })}</li>
              {data.teams && <li>{t('rewards.outOf', { count: data.teams })}</li>}
              {data.groupName && <li>{t('rewards.withTeam', { team: data.groupName })}</li>}
              {data.gamesTotal !== null && data.gamesPlayed !== null && (
                <li>{isSub(data) ? t('rewards.subLine', { played: data.gamesPlayed, total: data.gamesTotal }) : t('rewards.games', { played: data.gamesPlayed, total: data.gamesTotal })}</li>
              )}
            </ul>
            <DialogDescription className="text-xs text-ink-low">{t('rewards.flipHint')} {reduced ? t('rewards.stillHint') : t('rewards.tiltHint')}</DialogDescription>
            <p className="text-xs text-ink-low">{t('rewards.declared')}</p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
