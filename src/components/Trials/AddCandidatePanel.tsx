import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Segmented } from '@/components/analyst/shared'
import { DateField } from '@/components/ui/date-field'
import { useToast } from '@/hooks/useToast'
import { ROLES } from '@/lib/championRoles'
import { PLATFORMS } from '@/lib/riotRegionCore'
import { parseGuestInput } from '@/lib/tryoutsLogic'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import type { GuestAddResult, TrialCandidate, TrialRole } from '@/lib/trials'

const platformShort = (p: string) => p.replace(/\d+$/, '')

/** Right pane « Ajouter un candidat » (tryouts-2) and, with `editing`, « Modifier la fiche ». */
export function AddCandidatePanel({ groupId, editing, onDirty, onDone, onCancel }: {
  groupId: string
  editing?: TrialCandidate
  /** true once something was typed and not saved (the page asks before leaving). */
  onDirty?: (dirty: boolean) => void
  onDone: (r: { candidateId: string; result: GuestAddResult | null }) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [input, setInput] = useState('')
  const [platform, setPlatform] = useState('EUW1')
  const [role, setRole] = useState<TrialRole>(editing?.role ?? 'TOP')
  const [status, setStatus] = useState<'invited' | 'trialing'>('trialing')
  const [name, setName] = useState(editing?.displayName ?? '')
  const [start, setStart] = useState(editing?.periodStart?.slice(0, 10) ?? '')
  const [end, setEnd] = useState(editing?.periodEnd?.slice(0, 10) ?? '')
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const parsed = useMemo(() => (input.trim() ? parseGuestInput(input) : null), [input])
  const fromLink = parsed?.ok && parsed.platform && parsed.source === 'opgg'
  const effectivePlatform = parsed?.ok && parsed.platform ? parsed.platform : platform
  const inputError = parsed && !parsed.ok ? t(`tryouts.add.error.${parsed.error}`) : serverError
  const canSubmit = editing ? name.trim().length > 0 : !!parsed?.ok
  const typed = editing ? (name !== editing.displayName || notes !== (editing.notes ?? '') || role !== editing.role) : !!(input.trim() || notes.trim() || start || end)
  useEffect(() => { onDirty?.(typed) }, [typed]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  const dates = { periodStart: start || null, periodEnd: end || null }

  const submit = async () => {
    setBusy(true); setServerError(null)
    try {
      if (editing) {
        await window.api.trialsUpdate(editing.id, { displayName: name.trim(), role, notes: notes.trim() || null, ...dates })
        onDone({ candidateId: editing.id, result: null })
      } else {
        const r = await window.api.trialsInvite(groupId, { input: input.trim(), platform: parsed?.ok && parsed.platform ? null : platform, role, status, notes: notes.trim() || null, ...dates })
        if (r.resolve === 'not_found') setServerError(t('tryouts.add.error.not_found', { id: `${r.guest.gameName}#${r.guest.tagLine}`, region: platformShort(r.guest.platform) }))
        onDone({ candidateId: r.candidateId, result: r })
      }
    } catch (err) {
      const key = tryoutsErrorKey(err)
      setServerError(t(key))
      toast({ title: t(key), variant: 'destructive' })
    } finally { setBusy(false) }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (canSubmit && !busy) void submit() }}>
      <div>
        <h2 className="font-display text-xl font-bold normal-case text-ink-hi">{editing ? t('tryouts.edit.title') : t('tryouts.add.title')}</h2>
        {!editing && <p className="mt-1 text-xs text-ink-low">{t('tryouts.add.hint')}</p>}
      </div>

      {editing ? (
        <label className="block space-y-1 text-xs text-ink-low">{t('tryouts.edit.name')}
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} />
        </label>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <label className="space-y-1 text-xs text-ink-low">{t('tryouts.add.input')}
            <Input value={input} onChange={(e) => { setInput(e.target.value); setServerError(null) }} aria-invalid={!!inputError} spellCheck={false}
              className={inputError ? 'border-fatale' : undefined} placeholder="Kestrel#EUW" />
          </label>
          <div className="space-y-1 text-xs text-ink-low">{t('tryouts.add.region')}
            <Select value={effectivePlatform} onValueChange={setPlatform} disabled={!!fromLink}>
              <SelectTrigger aria-label={t('tryouts.add.region')}><SelectValue /></SelectTrigger>
              <SelectContent>{PLATFORMS.map((p) => <SelectItem key={p} value={p}>{platformShort(p)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2" aria-live="polite">
            {inputError ? <p className="text-xs text-fatale">{inputError}</p>
              : parsed?.ok ? <p className="text-xs text-win">{t(fromLink ? 'tryouts.add.readLink' : 'tryouts.add.read', { id: `${parsed.gameName}#${parsed.tagLine}`, region: platformShort(effectivePlatform) })}</p> : null}
          </div>
        </div>
      )}

      <div className="space-y-1 text-xs text-ink-low">{t('tryouts.role')}
        <div><Segmented label={t('tryouts.role')} value={role} onChange={setRole} options={ROLES.map((r) => ({ id: r as TrialRole, label: t(`tryouts.roles.${r}`) }))} /></div>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        {!editing && (
          <div className="space-y-1 text-xs text-ink-low">{t('tryouts.add.startStatus')}
            <div><Segmented label={t('tryouts.add.startStatus')} value={status} onChange={setStatus} options={[{ id: 'invited', label: t('tryouts.status.invited') }, { id: 'trialing', label: t('tryouts.status.trialing') }]} /></div>
          </div>
        )}
        <div className="space-y-1 text-xs text-ink-low">{t('tryouts.add.period')}
          <div className="flex items-center gap-2">
            <DateField value={start} onChange={setStart} className="w-36" label={t('trials.periodStart')} />
            <span aria-hidden>→</span>
            <DateField value={end} onChange={setEnd} className="w-36" label={t('trials.periodEnd')} />
          </div>
        </div>
      </div>

      <label className="block space-y-1 text-xs text-ink-low">{t('tryouts.add.notes')}
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} rows={3} />
      </label>

      <div className="flex gap-2">
        <Button type="submit" disabled={!canSubmit || busy}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{editing ? t('tryouts.edit.save') : t('tryouts.add.submit')}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
      </div>
      {!editing && <p className="border-t border-rule pt-3 text-xs text-ink-low">{t('tryouts.add.cost')}</p>}
    </form>
  )
}
