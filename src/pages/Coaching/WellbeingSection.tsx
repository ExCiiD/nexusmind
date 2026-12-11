import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, HeartPulse, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { PipScale, Stepper } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import { canReadWellbeing, playsInGroup } from '@/lib/permissions'
import { computeEnergyWinrateCorrelation, computeMoodDeclineAlert } from '@/lib/wellbeingCore'
import type { WellbeingCheckin } from '@/lib/wellbeing'
import type { NameOf } from '@/hooks/useCollab'
import { useWellbeingConsent } from '@/hooks/useWellbeingConsent'
import { useWellbeingScaleMin } from '@/hooks/useWellbeingScaleMin'
import { cn } from '@/lib/utils'
import { WellbeingConsentDialog } from '@/components/Wellbeing/WellbeingConsentDialog'
import { WellbeingSharePreview } from '@/components/Wellbeing/WellbeingSharePreview'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, userKey } from '@/lib/groupQueries'

const NO_CHECKINS: WellbeingCheckin[] = []
const NO_GAMES: Array<{ win: boolean; gameEndAt: number | string | null }> = []

interface Props { groups: Group[]; myUserId: string; nameOf: NameOf }

/** E6 (docs/PLAN_GESTION_EQUIPE.md): optional energy/mood/sleep check-in, private unless the player opts in per group. */
export function WellbeingSection({ groups, myUserId, nameOf }: Props) {
  const { t } = useTranslation()
  // #39: only staff whose main role is not player read the shared wellbeing (private.can_read_wellbeing).
  const staffGroups = groups.filter((g) => canReadWellbeing(g.myRole, g.myStaffRoles, g.myAlsoPlays === true))

  // Audit v2 (07/12, 300-330 px empty at 1440 / 1920): the card fills the tab, the team's wellbeing takes the rest of
  // the height (one tile a player with the recent trend), scrolling inside when the roster is long.
  return (
    <Card className="flex h-full min-h-0 flex-col">
      <CardHeader className="shrink-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <HeartPulse className="h-5 w-5 text-hextech-gold" />{t('wellbeing.title', { defaultValue: 'Wellbeing' })}
        </CardTitle>
        <CardDescription>{t('wellbeing.desc', { defaultValue: 'A quick, optional check-in before a session — private unless you opt in to share it with a group\'s staff.' })}</CardDescription>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        <div className="shrink-0"><MyCheckin myUserId={myUserId} /></div>
        {staffGroups.length > 0 && <TeamWellbeing staffGroups={staffGroups} nameOf={nameOf} />}
      </CardContent>
    </Card>
  )
}

/** My own check-in, consent and history (also in « Mon espace », § 16). */
export function MyCheckin({ myUserId }: { myUserId: string }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [energy, setEnergy] = useState('3')
  const [mood, setMood] = useState('3')
  const [sleep, setSleep] = useState('3')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  // Audit v2 B3: 0 only once the server accepts it.
  const scaleMin = useWellbeingScaleMin()
  // Consent to storing check-ins (privacy policy v0.3 § 3 bis): asked before
  // the first one is saved, and from users who already have some without it.
  const { granted, loading: consentLoading, available: consentApi, set: setConsent } = useWellbeingConsent()
  const [consentAsk, setConsentAsk] = useState<'first' | 'existing' | null>(null)
  // Perf gain 3: my check-ins, cached per cloud account.
  const mineQ = useCachedResource<{ checkins: WellbeingCheckin[]; games: Array<{ win: boolean; gameEndAt: number | string | null }> }>(
    userKey(myUserId, 'wellbeing'),
    async () => {
      const [mine, sessions] = await Promise.all([
        window.api.wellbeingListMine(60),
        window.api.collabPlayerSessions(myUserId).catch(() => []),
      ])
      return { checkins: mine, games: sessions.flatMap((s) => s.games.map((g) => ({ win: g.win, gameEndAt: g.gameEndAt }))) }
    })
  const checkins: WellbeingCheckin[] | null = mineQ.data?.checkins ?? (mineQ.failed ? NO_CHECKINS : null)
  const games = mineQ.data?.games ?? NO_GAMES
  const mineError = mineQ.error
  useEffect(() => { if (mineError) toast({ title: t(collabErrorKey(mineError)), variant: 'destructive' }) }, [mineError]) // eslint-disable-line react-hooks/exhaustive-deps
  const load = mineQ.load

  // Check-ins stored before consent existed: ask once on opening the tab.
  useEffect(() => {
    if (consentApi && !consentLoading && !granted && checkins && checkins.length > 0) setConsentAsk('existing')
  }, [consentApi, consentLoading, granted, checkins])

  const save = async () => {
    if (consentApi && !granted) { setConsentAsk('first'); return }
    await saveCheckin()
  }

  const saveCheckin = async () => {
    setSaving(true)
    try {
      const saved = await window.api.wellbeingAddCheckin({ energy: Number(energy), mood: Number(mood), sleep: Number(sleep), note: note.trim() || null })
      setNote('')
      await load()
      // Audit v2 B3: a server still on 1-5 got 1 instead of 0; the check-in is saved, the player is told.
      toast({ title: t(saved && saved.zeroRaised ? 'wellbeingAlerts.zeroRaised' : 'wellbeing.saved', { defaultValue: 'Check-in saved' }), variant: 'gold' })
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const correlation = useMemo(() => (checkins ? computeEnergyWinrateCorrelation(checkins, games) : null), [checkins, games])

  return (
    <div className="space-y-3 rounded-lg border border-hextech-border-dim p-3">
      <h4 className="text-sm font-medium text-hextech-text-bright">{t('wellbeing.myCheckin', { defaultValue: 'Quick check-in' })}</h4>
      {/* 06/12 (user: « arrêter d'utiliser des formulaires génériques »): three pip meters instead of 1-5 dropdowns. */}
      <div className="flex flex-wrap gap-x-6 gap-y-3 [&>*]:flex-[1_1_11rem]" /* beta.2 audit I5: the meters wrap on the card width (never the window) and a lone one takes the whole row */>
        {([
          ['energy', energy, setEnergy, 'wellbeing.energy', 'Energy'],
          ['mood', mood, setMood, 'wellbeing.mood', 'Mood'],
          ['sleep', sleep, setSleep, 'wellbeing.sleep', 'Sleep'],
        ] as const).map(([key, value, setter, label, k]) => (
          <PipScale key={key} id={`checkin-${key}`} min={scaleMin} label={t(label, { defaultValue: key })} value={Number(value)} onChange={(v) => setter(String(v))}
            lowLabel={t(`wellbeing.scale${k}Low`)} highLabel={t(`wellbeing.scale${k}High`)} />
        ))}
      </div>
      {/* 07/12: 0-5 (0 = au plus bas); a low or a 0 shows what each group's staff will see, before saving. */}
      <WellbeingSharePreview energy={Number(energy)} mood={Number(mood)} sleep={Number(sleep)} />
      <div className="flex flex-wrap items-end gap-2" /* beta.2 audit I5: wraps on the card width, the note keeps a readable width */>
        <label className="min-w-[12rem] flex-1 space-y-1">
          <span className="block text-xs font-medium text-ink-low">{t('wellbeing.scaleNoteLabel')}</span>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1} maxLength={500}
            className="min-h-[38px] resize-none border-rule-strong bg-ground/50 focus-visible:border-brand"
            placeholder={t('wellbeing.notePlaceholder', { defaultValue: 'Anything to add?' })} />
        </label>
        <Button onClick={save} disabled={saving || (consentApi && consentLoading)} className="h-[38px] shrink-0 gap-1.5 px-5 font-semibold">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <HeartPulse className="h-3.5 w-3.5" aria-hidden />}{t('wellbeing.save', { defaultValue: 'Log check-in' })}
        </Button>
      </div>

      {correlation && (correlation.lowEnergyGames > 0 || correlation.otherGames > 0) && (
        <p className="text-xs text-hextech-text-dim">
          {correlation.lowEnergyGames > 0 && correlation.lowEnergyWinrate != null &&
            t('wellbeing.correlationLow', { defaultValue: 'Games on a low-energy day (≤2): {{rate}}% winrate ({{count}} games)', rate: correlation.lowEnergyWinrate, count: correlation.lowEnergyGames })}
          {correlation.lowEnergyGames > 0 && correlation.otherGames > 0 && ' · '}
          {correlation.otherGames > 0 && correlation.otherWinrate != null &&
            t('wellbeing.correlationOther', { defaultValue: 'Other days: {{rate}}% winrate ({{count}} games)', rate: correlation.otherWinrate, count: correlation.otherGames })}
        </p>
      )}

      <WellbeingConsentDialog
        open={consentAsk !== null}
        mode={consentAsk ?? 'first'}
        existingCount={checkins?.length ?? 0}
        onOpenChange={(o) => { if (!o) setConsentAsk(null) }}
        onDecide={async (yes) => {
          const mode = consentAsk
          try {
            if (yes) {
              await setConsent(true)
              setConsentAsk(null)
              if (mode === 'first') await saveCheckin()
            } else if (mode === 'existing') {
              // Declining with check-ins already stored deletes them (part C, rule 5).
              await setConsent(false)
              setConsentAsk(null)
              await load()
            } else {
              setConsentAsk(null) // "Not now": nothing is saved, the form stays as it was.
            }
          } catch (err) {
            toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
          }
        }}
      />

      {checkins === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-hextech-text-dim" />
      ) : checkins.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-[11px] text-hextech-text-dim">
          {checkins.slice(0, 10).map((c) => (
            <li key={c.id} className="rounded bg-hextech-elevated/40 px-1.5 py-0.5">
              {new Date(c.createdAt).toLocaleDateString(i18n.language)} — {t('wellbeing.energyShort', { defaultValue: 'E' })}{c.energy} {t('wellbeing.moodShort', { defaultValue: 'M' })}{c.mood} {t('wellbeing.sleepShort', { defaultValue: 'S' })}{c.sleep}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TeamWellbeing({ staffGroups, nameOf }: { staffGroups: Group[]; nameOf: NameOf }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const groupId = staffGroups[0]?.id ?? null
  const group = staffGroups.find((g) => g.id === groupId)
  const [savingThreshold, setSavingThreshold] = useState(false)

  // Perf gain 3: the players' check-ins and the load threshold, cached per group (and its players).
  const playerIds = (group?.members ?? []).filter(playsInGroup).map((m) => m.userId).sort().join(',')
  const rowsQ = useCachedResource<WellbeingCheckin[]>(group ? groupKey(group.id, `wellbeing:${playerIds}`) : null,
    () => window.api.wellbeingListForGroup(playerIds ? playerIds.split(',') : []))
  const byPlayer = useMemo(() => {
    if (!rowsQ.data) return rowsQ.failed ? new Map<string, WellbeingCheckin[]>() : null
    const map = new Map<string, WellbeingCheckin[]>()
    for (const r of rowsQ.data) map.set(r.userId, [...(map.get(r.userId) ?? []), r])
    return map
  }, [rowsQ.data, rowsQ.failed])
  const rowsError = rowsQ.error
  useEffect(() => { if (rowsError) toast({ title: t(collabErrorKey(rowsError)), variant: 'destructive' }) }, [rowsError]) // eslint-disable-line react-hooks/exhaustive-deps
  const thresholdQ = useCachedResource<number | null>(group ? groupKey(group.id, 'wellbeing-threshold') : null,
    () => window.api.wellbeingGetLoadThreshold(group!.id).catch(() => null))
  const loadThreshold = thresholdQ.data ?? null
  const setLoadThreshold = thresholdQ.set

  if (!group) return null

  const saveThreshold = async (hours: number) => {
    if (!group || hours < 1 || hours > 100) return
    setSavingThreshold(true)
    try {
      await window.api.wellbeingSetLoadThreshold(group.id, hours)
      setLoadThreshold(hours)
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSavingThreshold(false)
    }
  }

  return (
    <div className="flex min-h-[220px] flex-1 flex-col gap-2 rounded-lg border border-hextech-border-dim p-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium text-hextech-text-bright">{t('wellbeing.team', { defaultValue: 'Team wellbeing' })}</h4>
      </div>
      {loadThreshold !== null && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-hextech-text-dim">
          {t('wellbeing.loadThresholdLabel', { defaultValue: 'Alert staff when a player (sharing both stats & wellbeing) plays more than' })}
          <Stepper label={t('wellbeing.loadThresholdLabel', { defaultValue: 'Load threshold' })} value={loadThreshold} min={1} max={100} suffix="h"
            disabled={savingThreshold} onChange={setLoadThreshold} onCommit={(v) => { void saveThreshold(v) }} />
          {t('wellbeing.loadThresholdSuffix', { defaultValue: 'h/week with a declining mood.' })}
        </div>
      )}
      {byPlayer === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-hextech-text-dim" />
      ) : byPlayer.size === 0 ? (
        <p className="text-xs text-hextech-text-dim">{t('wellbeing.noShared', { defaultValue: 'No player has shared their wellbeing check-ins in this group yet.' })}</p>
      ) : (
        <div className="xl:relative xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
        <ul className="grid min-h-full auto-rows-[minmax(116px,1fr)] gap-2 sm:grid-cols-2 xl:grid-cols-4" data-testid="team-wellbeing" /* audit 10/12: under 1280 px only the page panel scrolls */>
          {[...byPlayer.entries()].map(([userId, checkins]) => {
            const alert = computeMoodDeclineAlert(checkins)
            const latest = checkins[0]
            // The last check-ins, oldest first: the trend under each figure (it is what the « declining » alert reads).
            const recent = checkins.slice(0, 10).reverse()
            return (
              <li key={userId} className={cn('flex min-w-0 flex-col gap-2 rounded-md border bg-ground/40 px-3 py-2.5', alert ? 'border-grave/50' : 'border-rule')}>
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-ink-hi">{nameOf(userId)}</span>
                  {alert && (
                    <span className="flex shrink-0 items-center gap-1 rounded bg-grave/10 px-1.5 py-0.5 text-[10px] font-medium text-grave">
                      <AlertTriangle className="h-3 w-3" aria-hidden />{t('wellbeing.moodDeclining', { defaultValue: 'Mood declining' })}
                    </span>
                  )}
                </div>
                <div className="grid flex-1 grid-cols-3 gap-3">
                  {(['energy', 'mood', 'sleep'] as const).map((k) => (
                    <div key={k} className="flex min-w-0 flex-col">
                      <span className="text-[11px] text-ink-low">{t(`wellbeing.${k}`)}</span>
                      <span className="font-condensed text-xl font-extrabold leading-tight tabular-nums text-ink-hi">{latest[k]}<span className="text-xs font-semibold text-ink-low">/5</span></span>
                      <span role="img" className="mt-2 flex min-h-6 flex-1 items-end gap-1"
                        aria-label={t('wellbeing.recentTrend', { label: t(`wellbeing.${k}`), values: recent.map((c) => c[k]).join(', ') })}>
                        {recent.map((c) => (
                          <i key={c.id} className={cn('block min-w-0 max-w-[14px] flex-1 rounded-[2px]', c[k] <= 2 ? 'bg-grave/70' : 'bg-[var(--series-gold)] opacity-70')}
                            style={{ height: `${Math.max(8, (c[k] / 5) * 100)}%` }} />
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </li>
            )
          })}
        </ul>
        </div>
      )}
    </div>
  )
}
