import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PLATFORMS } from '@/lib/riotRegionCore'
import { parseGuestInput } from '@/lib/tryoutsLogic'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import { invalidateGroupTryouts } from '@/lib/groupQueries'
import { findGuestByRiotId, riotLinkState, showsRiotField, type RiotLinkFlight } from '@/lib/riotLinkCore'
import type { GuestPlayer, GuestResolveStatus, TrialCandidate } from '@/lib/trials'
import { cn } from '@/lib/utils'

const platformShort = (p: string) => p.replace(/\d+$/, '')
const FOUND: ReadonlyArray<GuestResolveStatus> = ['verified', 'member_match', 'merged']

// The links in flight, per file, outside React: closing the file does not stop the check (maquette v2/37 § 1).
const flights = new Map<string, RiotLinkFlight>()
/** Files linked from this field in this run of the app: the field stays on them, modifiable. */
const linked = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const emit = () => { version++; for (const l of listeners) l() }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
const setFlight = (id: string, patch: Partial<RiotLinkFlight>) => {
  const cur = flights.get(id) ?? { running: false, resolve: null, gamesFound: null, catchingUp: false, error: null }
  flights.set(id, { ...cur, ...patch })
  emit()
}

/**
 * Creates (or finds) the guest of this Riot ID, links it to the file, then checks the account and catches up the
 * games with the team. Existing calls only: guestAdd (which runs the catch-up), trialsUpdate({ guestId }), guestUpdate
 * and guestResolve for a retry, guestDetectGames after a late verification.
 */
async function link(groupId: string, c: TrialCandidate, input: string, platform: string | null, onDone: () => void) {
  const id = c.id
  setFlight(id, { running: true, resolve: null, gamesFound: null, catchingUp: false, error: null })
  linked.add(id)
  // A guest this call created, removed again if the link fails (an object: TS does not follow it into the catch).
  const created: { guest: GuestPlayer | null } = { guest: null }
  try {
    let resolve: GuestResolveStatus
    let found: number | null = null
    if (c.guestId) {
      // Modifier / Réessayer: same guest, new Riot ID (null = unchanged, check again).
      resolve = (await window.api.guestUpdate(c.guestId, { input, ...(platform ? { platform } : {}) })) ?? await window.api.guestResolve(c.guestId)
    } else {
      let guest: GuestPlayer
      try {
        const r = await window.api.guestAdd(groupId, { input, platform, displayName: c.displayName, lane: c.role })
        guest = r.guest; created.guest = r.guest; resolve = r.resolve
        found = r.guest.puuid ? r.gamesFound : null
      } catch (err) {
        // The group already has this account as a guest: link that one.
        const parsed = parseGuestInput(input)
        if (!/DUPLICATE/.test((err as Error)?.message ?? '') || !parsed.ok) throw err
        const hit = findGuestByRiotId(await window.api.guestsList(groupId), parsed.gameName, parsed.tagLine, parsed.platform ?? platform)
        if (!hit) throw err
        guest = hit
        resolve = hit.puuidStatus === 'verified' ? 'verified' : await window.api.guestResolve(hit.id)
      }
      await window.api.trialsUpdate(id, { guestId: guest.id })
      created.guest = null
    }
    setFlight(id, { running: false, resolve, gamesFound: found })
    if (FOUND.includes(resolve) && found == null && window.api.guestDetectGames) {
      setFlight(id, { catchingUp: true })
      const r = await window.api.guestDetectGames(groupId).catch(() => null)
      setFlight(id, { catchingUp: false, gamesFound: r?.found ?? null })
    }
  } catch (err) {
    // A guest created for nothing (the link failed) is removed again.
    if (created.guest) await window.api.guestRemove(created.guest.id).catch(() => undefined)
    setFlight(id, { running: false, error: tryoutsErrorKey(err) })
  } finally {
    invalidateGroupTryouts(groupId)
    onDone()
  }
}

/** True when the file shows the field (the page then hides its own « à vérifier » banner). */
export const riotFieldShown = (c: TrialCandidate) => showsRiotField(c, linked.has(c.id))

/** Lot 12 § 1: « Riot ID » at the top of a file created with a name only; 4 states (empty, checking, verified, not found). */
export function RiotIdField({ groupId, candidate: c, canWrite, onChanged }: {
  groupId: string
  candidate: TrialCandidate
  canWrite: boolean
  onChanged: () => void
}) {
  const { t } = useTranslation()
  useSyncExternalStore(subscribe, () => version)
  const flight = flights.get(c.id) ?? null
  const guest = c.guest
  const state = riotLinkState(guest, flight)
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState(guest ? `${guest.gameName}#${guest.tagLine}` : '')
  const [platform, setPlatform] = useState(guest?.platform ?? 'EUW1')
  useEffect(() => { if (guest) { setInput(`${guest.gameName}#${guest.tagLine}`); setPlatform(guest.platform) } }, [guest])
  const parsed = useMemo(() => (input.trim() ? parseGuestInput(input) : null), [input])
  const fromLink = !!(parsed?.ok && parsed.platform && parsed.source === 'opgg')
  const effectivePlatform = parsed?.ok && parsed.platform ? parsed.platform : platform

  if (!canWrite || !showsRiotField(c, linked.has(c.id))) return null

  const locked = state === 'checking' || (state === 'verified' && !editing)
  const region = platformShort(effectivePlatform)
  const submit = () => {
    if (!parsed?.ok) return
    setEditing(false)
    void link(groupId, c, input.trim(), fromLink ? null : platform, onChanged)
  }
  const inputError = parsed && !parsed.ok ? t(`tryouts.add.error.${parsed.error}`) : null
  const name = c.displayName

  const action = state === 'checking'
    ? <Button type="button" variant="outline" disabled><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />{t('tryouts.riotLink.checking')}</Button>
    : state === 'verified' && !editing
      ? <Button type="button" variant="outline" onClick={() => setEditing(true)}>{t('tryouts.riotLink.edit')}</Button>
      : state === 'notFound' || state === 'pending' || flight?.error
        ? <Button type="submit" disabled={!parsed?.ok}>{t('tryouts.riotLink.retry')}</Button>
        : <Button type="submit" variant={parsed?.ok ? 'default' : 'outline'} disabled={!parsed?.ok}>{t('tryouts.riotLink.link')}</Button>

  const help = flight?.error ? <p className="text-xs text-fatale">{t(flight.error)}</p>
    : inputError ? <p className="text-xs text-fatale">{inputError}</p>
      : state === 'checking' ? <p className="text-xs text-ink-low">{t('tryouts.riotLink.checkingHint')}</p>
        : state === 'verified' && !editing ? (
          <p className="text-xs text-ink-low">
            {region} · {flight?.catchingUp ? t('tryouts.riotLink.catchingUp')
              : flight?.gamesFound === 0 ? t('tryouts.riotLink.caughtUpNone') : flight?.gamesFound != null ? t('tryouts.riotLink.caughtUp', { count: flight.gamesFound })
                : t('tryouts.riotLink.verifiedHint')}
          </p>
        )
          : state === 'notFound' ? <p className="text-xs text-fatale">{t('tryouts.riotLink.notFound', { region })}</p>
            : state === 'pending' ? <p className="text-xs text-ink-low">{t('tryouts.riotLink.pending')}</p>
              : <p className="text-xs text-ink-low">{t('tryouts.riotLink.emptyHint', { name })}</p>

  return (
    <form
      className="space-y-1.5 rounded-lg border border-rule bg-surface/40 p-3"
      data-riot-link={state}
      onSubmit={(e) => { e.preventDefault(); if (!locked) submit() }}
    >
      <label htmlFor={`riot-${c.id}`} className="text-xs text-ink-low">{t('tryouts.riotLink.label')}</label>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Input
            id={`riot-${c.id}`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            readOnly={locked}
            spellCheck={false}
            placeholder={t('tryouts.riotLink.placeholder')}
            aria-invalid={state === 'notFound' || !!inputError}
            className={cn(
              state === 'verified' && !editing && 'border-win pr-32',
              (state === 'notFound' || inputError) && 'border-fatale',
            )}
          />
          {state === 'verified' && !editing && (
            <span className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1 text-xs text-win"><Check className="h-3.5 w-3.5" />{t('tryouts.riotLink.found')}</span>
          )}
        </div>
        <div className="w-24">
          <Select value={effectivePlatform} onValueChange={setPlatform} disabled={locked || fromLink}>
            <SelectTrigger aria-label={t('tryouts.add.region')}><SelectValue /></SelectTrigger>
            <SelectContent>{PLATFORMS.map((p) => <SelectItem key={p} value={p}>{platformShort(p)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {action}
      </div>
      <div aria-live="polite">{help}</div>
    </form>
  )
}
