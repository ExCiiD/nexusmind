import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Eye, FlaskConical, History, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChoiceRail, GamePanel } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { DEVADMIN_ROLES, type DevAdminGroup, type DevAdminLogEntry, type DevAdminRole } from '@/lib/devadminCore'
import { openDevAdminView, useDevAdminStore } from '@/lib/devadminStore'
import { MfaGate } from './MfaGate'
import { TeamLinksTab } from './TeamLinksTab'
import { AccessRequestsTab } from './AccessRequestsTab'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { cn } from '@/lib/utils'

type DevAdminTab = 'views' | 'links' | 'requests'

/**
 * 11/12/2026 (DECISIONS 10/12, « Compte DevAdmin »): app admins only. Pick a group and a role, then the whole app shows
 * that group as that role, read-only (« essai à blanc »: buttons answer, nothing is sent). Each opening is logged;
 * the log, on the right, is the admin's own.
 */
export function DevAdminPage() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const busy = useDevAdminStore((s) => s.busy)
  const [admin, setAdmin] = useState<boolean | null>(null)
  const [groups, setGroups] = useState<DevAdminGroup[]>([])
  const [log, setLog] = useState<DevAdminLogEntry[]>([])
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [role, setRole] = useState<DevAdminRole>('coach')
  const [tab, setTab] = useState<DevAdminTab>('views')

  // Cyber DA2: the server answers only a session at aal2 (TOTP verified): the second factor comes first.
  const [mfaOk, setMfaOk] = useState<boolean | null>(null)
  const loadAll = async () => {
    setGroups(await window.api.devAdminGroups?.().catch(() => []) ?? [])
    setLog(await window.api.devAdminLog?.().catch(() => []) ?? [])
  }
  useEffect(() => {
    void (async () => {
      const ok = await window.api.accessIsAdmin().catch(() => false)
      setAdmin(ok === true)
      if (!ok) return
      const mfa = await window.api.devAdminMfaStatus?.().catch(() => null)
      const passed = !window.api.devAdminMfaStatus || mfa?.level === 'aal2'
      setMfaOk(passed)
      if (passed) await loadAll()
    })()
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? groups.filter((g) => g.name.toLowerCase().includes(q)) : groups
  }, [groups, query])

  const open = async () => {
    if (!picked) return
    try {
      await openDevAdminView(picked, role)
      navigate('/management')
    } catch {
      toast({ title: t('devAdmin.openFailed'), variant: 'destructive' })
    }
  }

  if (admin === null) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden /></div>
  if (!admin) return <p className="p-6 text-sm text-ink-low">{t('devAdmin.adminsOnly')}</p>
  if (mfaOk === false) return <MfaGate onPassed={() => { setMfaOk(true); void loadAll() }} />

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 pt-2">
      <header className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="flex items-center gap-2 font-condensed text-3xl font-extrabold text-ink-hi"><FlaskConical className="h-6 w-6 text-fatale" aria-hidden />{t('devAdmin.title')}</h1>
        <p className="text-sm text-ink-low">{tab === 'views' ? t('devAdmin.subtitle') : tab === 'links' ? t('devAdmin.teamLinks.subtitle') : t('devAdmin.accessRequests.subtitle')}</p>
        {(window.api.devAdminTeamLinks || window.api.devAdminAccessRequests) && (
          <FramedTabs className="ml-auto self-center" label={t('devAdmin.title')} value={tab} onChange={setTab} testId="devadmin-tabs"
            items={[{ id: 'views' as const, label: t('devAdmin.tabs.views') },
              ...(window.api.devAdminTeamLinks ? [{ id: 'links' as const, label: t('devAdmin.tabs.links') }] : []),
              ...(window.api.devAdminAccessRequests ? [{ id: 'requests' as const, label: t('devAdmin.tabs.requests') }] : [])]} />
        )}
      </header>
      {tab === 'links' ? <TeamLinksTab /> : tab === 'requests' ? <AccessRequestsTab /> : (
      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[3fr_2fr] xl:items-start">
        <GamePanel title={t('devAdmin.groups', { count: groups.length })} icon={<Eye className="h-4 w-4" />} className="flex max-h-full min-h-0 flex-col gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-low" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('devAdmin.search')} aria-label={t('devAdmin.search')} className="pl-9" />
          </div>
          <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1" role="listbox" aria-label={t('devAdmin.groups', { count: groups.length })} data-testid="devadmin-groups">
            {shown.map((g) => (
              <li key={g.id} role="option" aria-selected={picked === g.id}>
                <button type="button" onClick={() => setPicked(g.id)}
                  className={cn('flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
                    picked === g.id ? 'border-brand bg-brand/10' : 'border-rule hover:border-ink-low')}>
                  <span className="min-w-0 truncate text-sm font-semibold text-ink-hi">{g.name}</span>
                  <span className="shrink-0 text-xs text-ink-low">{t(`devAdmin.kind.${g.kind}`)} · {t('devAdmin.members', { count: g.members })}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-1 text-sm text-ink-low">{t('devAdmin.noGroup')}</li>}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-3">
            <ChoiceRail label={t('devAdmin.roleLabel')} value={role} onChange={setRole}
              options={DEVADMIN_ROLES.map((r) => ({ id: r, label: t(`devAdmin.roles.${r}`) }))} />
            <Button className="ml-auto gap-1.5 disabled:text-ink-low" disabled={!picked || busy} onClick={() => { void open() }} data-testid="devadmin-open">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}{t('devAdmin.open')}
            </Button>
          </div>
          <p className="text-xs text-ink-low">{t('devAdmin.rules')}</p>
        </GamePanel>
        <GamePanel title={t('devAdmin.log')} icon={<History className="h-4 w-4" />} className="flex max-h-full min-h-0 flex-col gap-2">
          <p className="text-xs text-ink-low">{t('devAdmin.logDesc')}</p>
          <ul className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto" data-testid="devadmin-log">
            {log.map((l, i) => (
              <li key={`${l.openedAt}-${i}`} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 truncate text-ink-hi">{l.groupName ?? t('devAdmin.deletedGroup')}</span>
                <span className="shrink-0 text-xs text-ink-low">{t(`devAdmin.roles.${l.role}`)} · {new Date(l.openedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}</span>
              </li>
            ))}
            {log.length === 0 && <li className="py-1.5 text-sm text-ink-low">{t('devAdmin.logEmpty')}</li>}
          </ul>
        </GamePanel>
      </div>
      )}
    </div>
  )
}
