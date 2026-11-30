import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { regionDisplayNames, regionShortLabels } from '@/lib/regions'
import { useUserStore } from '@/store/useUserStore'
import { Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from 'react-i18next'
import type { RiotAccountPreview } from '@/lib/ipc'
import { cn } from '@/lib/utils'

interface RiotConnectStepProps {
  onNext: (isReturningUser: boolean) => void
  onBack?: () => void
  displayName?: string
}

/** « Name#TAG » → its two parts (the last # splits them, a name may not contain one). */
export function parseRiotId(raw: string): { gameName: string; tagLine: string } | null {
  const v = raw.trim()
  const i = v.lastIndexOf('#')
  if (i <= 0 || i === v.length - 1) return null
  return { gameName: v.slice(0, i).trim(), tagLine: v.slice(i + 1).trim() }
}

/** Riot lanes as the app says them (lot 3: « Mid », never MIDDLE). */
const LANE: Record<string, string> = { TOP: 'Top', JUNGLE: 'Jungle', MIDDLE: 'Mid', MID: 'Mid', BOTTOM: 'ADC', ADC: 'ADC', UTILITY: 'Support', SUPPORT: 'Support' }
/** « EMERALD II » → « Emerald II ». */
function rankLabel(rank: string): string {
  return rank.split(' ').map((w, i) => (i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w)).join(' ')
}

/** The account's profile icon (Community Dragon, like the saved accounts), its initial while it loads or if it fails. */
function ProfileIcon({ id, name }: { id?: number | null; name: string }) {
  const [failed, setFailed] = useState(false)
  const initial = <span className="text-sm font-semibold text-ink-hi">{name.charAt(0).toUpperCase()}</span>
  return (
    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised">
      {id != null && !failed
        ? <img src={`https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/profile-icons/${id}.jpg`} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
        : initial}
    </span>
  )
}

type Lookup = { state: 'idle' } | { state: 'loading' } | { state: 'found'; account: RiotAccountPreview } | { state: 'missing' } | { state: 'error' }

/**
 * Step 2 of the onboarding, refonte v2 lot 3 (v2/6-onboarding-compte.png): one Riot ID field (« Name#TAG », the tag dimmed)
 * and the server; the account found (rank, lanes, ranked games) with « Pas toi ? Changer » when the main process can look
 * it up (`lookupRiotAccount`, optional); Retour / Continuer. Continuer connects the account as before (`connectRiot`).
 */
export function RiotConnectStep({ onNext, onBack, displayName }: RiotConnectStepProps) {
  const { t } = useTranslation()
  const [riotId, setRiotId] = useState('')
  const [region, setRegion] = useState('EUW1')
  const [loading, setLoading] = useState(false)
  const [touched, setTouched] = useState(false)
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' })
  // « Réessayer » after a failed look-up runs it again (a failure is not cached by the main process).
  const [retry, setRetry] = useState(0)
  const setUser = useUserStore((s) => s.setUser)
  const { toast } = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const parsed = parseRiotId(riotId)
  const canLookUp = typeof window.api.lookupRiotAccount === 'function'

  // The preview, 500 ms after the last keystroke (and on a server change).
  useEffect(() => {
    if (!canLookUp || !parsed) { setLookup({ state: 'idle' }); return }
    let alive = true
    setLookup({ state: 'loading' })
    const timer = setTimeout(() => {
      window.api.lookupRiotAccount!(parsed.gameName, parsed.tagLine, region)
        .then((account) => { if (alive) setLookup(account ? { state: 'found', account } : { state: 'missing' }) })
        .catch(() => { if (alive) setLookup({ state: 'error' }) })
    }, 500)
    return () => { alive = false; clearTimeout(timer) }
  }, [parsed?.gameName, parsed?.tagLine, region, canLookUp, retry]) // eslint-disable-line react-hooks/exhaustive-deps -- the parsed parts are the inputs

  const connectRiot = async () => {
    setTouched(true)
    if (!parsed) { inputRef.current?.focus(); return }
    if (lookup.state === 'missing') { inputRef.current?.focus(); return }
    setLoading(true)
    try {
      const result = await window.api.connectRiot(parsed.gameName, parsed.tagLine, region, displayName)
      // Strip the isNewUser flag before putting into store
      const { isNewUser, ...user } = result
      setUser(user)
      toast({
        title: t('riotConnect.toast.successTitle'),
        description: t('riotConnect.toast.successDesc', { name: displayName || `${parsed.gameName}#${parsed.tagLine}` }),
        variant: 'gold',
      })
      onNext(!isNewUser)
    } catch (err: any) {
      toast({ title: t('riotConnect.toast.errorTitle'), description: err.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  const hashAt = riotId.lastIndexOf('#')
  const idError = touched && !parsed
  const shortRegion = regionShortLabels[region] ?? region

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!loading) void connectRiot() }} noValidate data-testid="riot-connect-step">
      <h1 className="t-page">{t('authV2.riot.title')}</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink">{t('authV2.riot.desc')}</p>

      <div className="mt-8 grid grid-cols-[1fr_144px] gap-4">
        <div className="space-y-2">
          <Label htmlFor="riotId">{t('authV2.riot.idLabel')}</Label>
          {/* The tag after « # » is dimmed: the text is drawn under a transparent field. */}
          <div className="relative">
            <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre px-3 text-sm">
              {hashAt > 0
                ? <><span className="text-ink-hi">{riotId.slice(0, hashAt)}</span><span className="text-ink-low">{riotId.slice(hashAt)}</span></>
                : <span className="text-ink-hi">{riotId}</span>}
            </div>
            <Input ref={inputRef} id="riotId" value={riotId} autoFocus autoComplete="off" spellCheck={false}
              onChange={(e) => { setRiotId(e.target.value); setTouched(false) }} placeholder={t('authV2.riot.idPlaceholder')}
              aria-invalid={idError || undefined} aria-describedby="riotId-hint"
              className="h-11 bg-transparent text-transparent caret-[var(--text-hi)] selection:bg-raised selection:text-transparent" />
          </div>
          <p id="riotId-hint" className={cn('text-xs font-medium', idError ? 'text-fatale' : 'text-ink-low')} role={idError ? 'alert' : undefined}>
            {idError ? t('authV2.riot.idError') : t('authV2.riot.idHint')}
          </p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="riot-region">{t('authV2.riot.server')}</Label>
          <Select value={region} onValueChange={setRegion}>
            <SelectTrigger id="riot-region" className="h-11" aria-label={t('authV2.riot.server')}><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(regionDisplayNames).map(([code, name]) => (
                <SelectItem key={code} value={code}>{regionShortLabels[code] ?? code} · {name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* The account found (when the main process can look it up). */}
      {lookup.state !== 'idle' && parsed && (
        <div className="mt-6 rounded-md border border-rule bg-surface px-5 py-4" aria-live="polite" data-testid="riot-preview">
          {lookup.state === 'loading' ? (
            <p className="flex items-center gap-2 text-sm text-ink"><Loader2 className="h-4 w-4 animate-spin text-ink-low" aria-hidden />{t('authV2.riot.searching')}</p>
          ) : lookup.state === 'found' ? (
            <>
              <div className="flex items-center gap-4">
                <ProfileIcon id={lookup.account.profileIconId} name={lookup.account.gameName} />
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-ink-hi">{lookup.account.gameName}<span className="text-ink-low">#{lookup.account.tagLine}</span></p>
                  <p className="mt-0.5 text-[13px] font-medium text-ink">
                    {[
                      lookup.account.rank ? rankLabel(lookup.account.rank) : t('authV2.riot.unranked'),
                      (lookup.account.roles ?? []).slice(0, 2).map((r) => LANE[r] ?? r).join(', ') || null,
                      lookup.account.rankedGames != null ? t('authV2.riot.rankedGames', { count: lookup.account.rankedGames }) : null,
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 font-medium text-win"><span aria-hidden className="h-2 w-2 rounded-full bg-win" />{t('authV2.riot.found')}</span>
                <button type="button" className="font-semibold text-brand underline-offset-4 hover:underline"
                  onClick={() => { setRiotId(''); setLookup({ state: 'idle' }); inputRef.current?.focus() }}>
                  {t('authV2.riot.notYou')}
                </button>
              </div>
            </>
          ) : lookup.state === 'missing' ? (
            <p className="text-sm text-ink"><span className="font-semibold text-fatale">{t('authV2.riot.missingWord')}</span> {t('authV2.riot.missing', { region: shortRegion })}</p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3" data-testid="riot-preview-error">
              <p className="text-sm text-ink">{t('authV2.riot.lookupFailed')}</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => setRetry((n) => n + 1)}>{t('authV2.riot.retry')}</Button>
            </div>
          )}
        </div>
      )}

      <div className="mt-10 flex items-center justify-between gap-4">
        {onBack ? <Button type="button" variant="secondary" className="h-11 px-6" onClick={onBack}>{t('authV2.back')}</Button> : <span />}
        <Button type="submit" className="h-11 w-[200px]" disabled={loading} data-testid="riot-continue">
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
          {t('authV2.continue')}
        </Button>
      </div>
      <p className="mt-10 text-xs font-medium text-ink-low">{t('authV2.riot.secondAccount')}</p>
    </form>
  )
}
