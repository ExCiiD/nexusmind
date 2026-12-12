/**
 * 12/12 · Comptes reliés par le staff (DECISIONS 12/12, maquette docs/design/comptes-staff-12-12, contract
 * docs/contracts/staff-linked-accounts.md). Three entry points, shared by the desktop and the web:
 *  - PlayerAccountsButton: « Comptes » on a player's line (Management › Vue d'ensemble): his accounts, who linked
 *    what and when, link by Riot ID / op.gg, unlink, the refusals, and the accounts « repérés dans vos sessions »;
 *  - LinkUnknownButton: « Relier à… » on an unknown account of a team session sheet, plus « Créer un joueur en essai
 *    avec ce compte »;
 *  - MyStaffLinkedAccounts: the confirmed player's view (Paramètres › Comptes liés), « Ce n'est pas mon compte ».
 * The rights are checked by the server; the buttons only show to the staff (owner, coach, manager, analyst).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { RosterEntry } from '@/lib/trials'
import type {
  MyStaffLinkedAccount, StaffLinkRefusal, StaffLinkResult, StaffLinkTarget, StaffLinkedAccount, UnknownSessionAccount,
} from '@/lib/staffLinks'
import { invalidateGroupTryouts } from '@/lib/groupQueries'
import { isRealPuuid } from '@/lib/staffLinkedAccountsCore'

/** An account seen in a session game: a real puuid, or (custom game read from the client) its Riot ID only. */
export interface SeenAccount { puuid: string | null; gameName: string; tagLine: string | null; platform?: string | null }
/**
 * Links an account seen in a session game. A real puuid goes through the stored match (verified at once); a
 * placeholder (« lcu-unknown-1 », bug 12/12) through its Riot ID, which the server then resolves with Riot.
 */
async function linkSeenAccount(groupId: string, target: StaffLinkTarget, account: SeenAccount, sessionGameId: string, tagLine: string | null): Promise<StaffLinkResult> {
  if (isRealPuuid(account.puuid)) return api().staffLinkSessionAccount!(groupId, target, sessionGameId, account.puuid)
  const tag = (tagLine ?? account.tagLine ?? '').replace(/^#/, '').trim()
  if (!tag) return { ok: false, error: 'no_tag' }
  return api().staffLinkAccount!(groupId, target, `${account.gameName}#${tag}`, account.platform ?? 'EUW1')
}

const LINK_ROLES = ['owner', 'coach', 'manager', 'analyst']
/** Who may link (the user's answer 3: the analyst too). The server checks the same. */
export function canLinkAccounts(group: Pick<Group, 'myRole' | 'myStaffRoles'> | null | undefined): boolean {
  return !!group && (LINK_ROLES.includes(group.myRole) || (group.myStaffRoles ?? []).some((r) => LINK_ROLES.includes(r)))
}
const api = () => window.api as Partial<typeof window.api>
const PLATFORMS = ['EUW1', 'EUN1', 'TR1', 'RU', 'ME1', 'NA1', 'BR1', 'LA1', 'LA2', 'OC1', 'KR', 'JP1', 'SG2', 'PH2', 'TH2', 'TW2', 'VN2']
const fmtDate = (iso: string, lang: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit' }) }
const sameTarget = (l: Pick<StaffLinkedAccount, 'targetUserId' | 'targetGuestId'>, t: StaffLinkTarget) => (t.userId ? l.targetUserId === t.userId : l.targetGuestId === t.guestId)
const targetOf = (e: Pick<RosterEntry, 'userId' | 'guestId'>): StaffLinkTarget | null => (e.userId ? { userId: e.userId } : e.guestId ? { guestId: e.guestId } : null)

/** The toast key of a failed link (staffLinkedAccountsCore codes). */
function useLinkFeedback() {
  const { t } = useTranslation()
  const { toast } = useToast()
  return useCallback((r: StaffLinkResult | { ok: true } | { ok: false; error: string }, okKey?: string) => {
    if (!r.ok) { toast({ title: t(`staffLinks.errors.${r.error}`, { defaultValue: t('staffLinks.errors.generic') }), variant: 'destructive' }); return false }
    const status = 'status' in r ? r.status : 'verified'
    if (status !== 'verified') { toast({ title: t(`staffLinks.status.${status}`) }); return true }
    if (okKey) toast({ title: t(okKey) })
    return true
  }, [t, toast])
}

/** A button and its panel rendered on <body> (never clipped by a table's scroll box), placed under or above it. */
function AnchoredPanel({ label, ariaLabel, width, buttonClassName, children }: {
  label: ReactNode; ariaLabel: string; width: number; buttonClassName?: string; children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const vw = window.innerWidth, vh = window.innerHeight
    const h = Math.min(panelRef.current?.offsetHeight ?? 420, vh - 16)
    const left = Math.min(Math.max(8, r.left), vw - width - 8)
    if (r.bottom + 6 + h <= vh - 8) { setPos({ top: r.bottom + 6, left }); return }
    if (r.top - 6 - h >= 8) { setPos({ top: r.top - 6 - h, left }); return }
    // Neither under nor above: beside the button (never over it, nor over what it belongs to), centred on it.
    const side = r.right + 8 + width <= vw - 8 ? r.right + 8 : Math.max(8, r.left - 8 - width)
    setPos({ top: Math.min(Math.max(8, r.top + r.height / 2 - h / 2), vh - h - 8), left: side })
  }, [width])
  useLayoutEffect(() => { if (open) place() }, [open, place])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { const tg = e.target as Node; if (!panelRef.current?.contains(tg) && !btnRef.current?.contains(tg)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() } }
    const ro = new ResizeObserver(() => place())
    if (panelRef.current) ro.observe(panelRef.current)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      ro.disconnect()
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])
  return (
    <>
      <button ref={btnRef} type="button" aria-expanded={open} aria-haspopup="dialog" title={ariaLabel}
        onClick={(e) => { e.stopPropagation(); if (!open) place(); setOpen((o) => !o) }}
        className={cn('inline-flex h-7 cursor-pointer items-center rounded-md border border-rule-strong px-2 text-xs font-medium not-italic text-ink hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', buttonClassName)}>
        {label}
      </button>
      {open && createPortal(
        // A click in the panel bubbles through React to the button's parents: a clickable row ignores targets outside it.
        <div ref={panelRef} role="dialog" aria-label={ariaLabel}
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width }}
          className="z-popover max-h-[calc(100vh-16px)] overflow-y-auto rounded-md border border-rule-strong bg-surface p-3 text-xs shadow-menu">
          {children(() => setOpen(false))}
        </div>, document.body)}
    </>
  )
}

const Tag = ({ children, gold }: { children: ReactNode; gold?: boolean }) => (
  <span className={cn('inline-flex h-[18px] items-center rounded-sm border px-1.5 text-[10px] font-semibold', gold ? 'border-brand/70 text-brand' : 'border-rule-strong text-ink-low')}>{children}</span>
)
const SectionTitle = ({ children }: { children: ReactNode }) => <p className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wide text-ink-low">{children}</p>

/** One account row: name, tag, a line under it, an action on the right. */
function AccountRow({ name, tag, tags, line, action, dim }: { name: string; tag: string; tags?: ReactNode; line: ReactNode; action?: ReactNode; dim?: boolean }) {
  return (
    <div className={cn('mt-1.5 flex items-center gap-2 rounded-md border border-rule bg-ground/40 px-2.5 py-2', dim && 'opacity-60')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5"><span className="font-semibold text-ink-hi">{name}</span><span className="text-ink-low">{tag}</span>{tags}</div>
        <div className="mt-0.5 text-ink-low">{line}</div>
      </div>
      {action}
    </div>
  )
}

/** « Comptes » of one player (Management). */
type AccountsEntry = Pick<RosterEntry, 'userId' | 'guestId' | 'displayName' | 'riotId' | 'kind'>
export function PlayerAccountsButton({ group, entry, nameOf, onChanged, compact, label, seenFirst }: {
  group: Group; entry: AccountsEntry; nameOf: (userId: string | null) => string; onChanged?: () => void
  /** An icon (and the count) only, on a line whose name cell is narrow. */
  compact?: boolean
  /** The button's text instead of « Comptes » (the trial sheet: « Relier un compte »). */
  label?: string
  /** The trial sheet: the accounts seen in the sessions first, all of them, then the Riot ID field. */
  seenFirst?: boolean
}) {
  const { t } = useTranslation()
  const target = targetOf(entry)
  const [links, setLinks] = useState<StaffLinkedAccount[] | null>(null)
  const [refusals, setRefusals] = useState<StaffLinkRefusal[]>([])
  const [candidates, setCandidates] = useState<UnknownSessionAccount[] | null>(null)
  const load = useCallback(async () => {
    const a = api()
    if (!a.staffLinksList) { setLinks([]); return }
    const r = await a.staffLinksList(group.id).catch(() => ({ links: [], refusals: [] }))
    setLinks(r.links); setRefusals(r.refusals)
  }, [group.id])
  useEffect(() => { void load() }, [load])
  const mine = useMemo(() => (target && links ? links.filter((l) => sameTarget(l, target)) : []), [links, target])
  if (!target) return null
  const count = 1 + mine.filter((l) => l.status === 'verified').length
  return (
    <AnchoredPanel width={470} ariaLabel={t('staffLinks.panel.title', { name: entry.displayName })}
      buttonClassName={mine.length ? 'border-brand/70 text-brand' : undefined}
      label={label ? <><Link2 className="mr-1.5 h-3.5 w-3.5" aria-hidden />{label}</> : compact
        ? <><Link2 className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">{mine.length ? t('staffLinks.button.withCount', { count }) : t('staffLinks.button.label')}</span></>
        : mine.length ? t('staffLinks.button.withCount', { count }) : t('staffLinks.button.label')}>
      {() => <AccountsPanelBody seenFirst={seenFirst} group={group} entry={entry} target={target} mine={mine} refusals={refusals.filter((r) => entry.userId && r.userId === entry.userId)}
        candidates={candidates} loadCandidates={async () => setCandidates(await api().staffLinkCandidates?.(group.id).catch(() => []) ?? [])}
        nameOf={nameOf} reload={async () => { await load(); invalidateGroupTryouts(group.id); onChanged?.() }} />}
    </AnchoredPanel>
  )
}

function AccountsPanelBody({ group, entry, target, mine, refusals, candidates, loadCandidates, nameOf, reload, seenFirst }: {
  seenFirst?: boolean
  group: Group; entry: AccountsEntry; target: StaffLinkTarget; mine: StaffLinkedAccount[]; refusals: StaffLinkRefusal[]
  candidates: UnknownSessionAccount[] | null; loadCandidates: () => Promise<void>; nameOf: (id: string | null) => string; reload: () => Promise<void>
}) {
  const { t, i18n } = useTranslation()
  const feedback = useLinkFeedback()
  const canLink = canLinkAccounts(group)
  const [input, setInput] = useState('')
  const [platform, setPlatform] = useState('EUW1')
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => { if (canLink && candidates === null) void loadCandidates() }, [canLink, candidates, loadCandidates])
  const run = async (key: string, fn: () => Promise<boolean>) => { setBusy(key); try { if (await fn()) await reload() } finally { setBusy(null) } }
  const [mainName, mainTag] = (entry.riotId ?? '').split('#')
  const statusLine = (l: StaffLinkedAccount) => {
    const who = t('staffLinks.linkedBy', { name: nameOf(l.linkedBy), date: fmtDate(l.linkedAt, i18n.language) })
    const from = l.source === 'session' ? ` · ${t('staffLinks.fromSession')}` : ''
    return l.status === 'verified' ? `${who}${from}` : <>{who}{from} · <span className={l.status === 'pending' ? 'text-ink' : 'text-grave'}>{t(`staffLinks.status.${l.status}`)}</span></>
  }
  const seen = (
    <>
      <SectionTitle>{t('staffLinks.seenTitle')}</SectionTitle>
      {candidates === null ? <Loader2 className="h-4 w-4 animate-spin text-ink-low" />
        : candidates.length === 0 ? <p className="text-ink-low">{t('staffLinks.seenNone')}</p>
          : <div className={seenFirst ? 'max-h-[260px] overflow-y-auto pr-1' : undefined}>
            {(seenFirst ? candidates : candidates.slice(0, 4)).map((c) => (
              <AccountRow key={c.key} name={c.gameName} tag={c.tagLine ? `#${c.tagLine}` : ''}
                line={c.lastPlayedAt ? t('staffLinks.seenLineLast', { count: c.games.length, date: fmtDate(new Date(c.lastPlayedAt).toISOString(), i18n.language) }) : t('staffLinks.seenLine', { count: c.games.length })}
                action={<Button size="sm" variant="outline" className="h-7 shrink-0" disabled={!!busy || (!c.puuid && !c.tagLine)} title={!c.puuid && !c.tagLine ? t('staffLinks.errors.no_tag') : undefined}
                  onClick={() => run(c.key, async () => { const ok = feedback(await linkSeenAccount(group.id, target, c, c.games[0].sessionGameId, null), 'staffLinks.linked'); if (ok) await loadCandidates(); return ok })}>
                  {busy === c.key ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('staffLinks.linkTo', { name: entry.displayName })}
                </Button>} />
            ))}
          </div>}
    </>
  )
  const form = (
    <>
      <SectionTitle>{t('staffLinks.addTitle')}</SectionTitle>
      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!input.trim()) return; void run('add', async () => { const ok = feedback(await api().staffLinkAccount!(group.id, target, input.trim(), platform), 'staffLinks.linked'); if (ok) setInput(''); return ok }) }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('staffLinks.inputPlaceholder')} aria-label={t('staffLinks.inputPlaceholder')}
          className="h-8 min-w-0 flex-1 rounded-md border border-rule-strong bg-ground/60 px-2 text-xs text-ink-hi placeholder:text-ink-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
        <select value={platform} onChange={(e) => setPlatform(e.target.value)} aria-label={t('staffLinks.platform')}
          className="h-8 rounded-md border border-rule-strong bg-ground/60 px-1.5 text-xs text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <Button type="submit" size="sm" className="h-8" disabled={!!busy || !input.trim()}>{busy === 'add' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('staffLinks.link')}</Button>
      </form>
    </>
  )
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold text-ink-hi">{t('staffLinks.panel.title', { name: entry.displayName })}</p>
        <span className="text-ink-low">{entry.kind === 'guest' ? t('staffLinks.panel.handMade') : t('staffLinks.panel.confirmed')}</span>
      </div>
      {entry.riotId && <AccountRow name={mainName} tag={`#${mainTag ?? ''}`} tags={<Tag gold>{t('staffLinks.main')}</Tag>} line={entry.kind === 'guest' ? t('staffLinks.mainGuest') : t('staffLinks.mainMember')} />}
      {mine.map((l) => (
        <AccountRow key={l.id} name={l.gameName} tag={`#${l.tagLine} · ${l.platform}`} tags={<Tag>{t('staffLinks.byStaff')}</Tag>} line={statusLine(l)}
          action={canLink ? (
            <div className="flex shrink-0 gap-1">
              {l.status === 'pending' && <Button size="sm" variant="outline" className="h-7" disabled={!!busy} onClick={() => run(l.id, async () => feedback({ ok: true, id: l.id, status: await api().staffLinkResolve!(l.id) }))}>{t('staffLinks.retry')}</Button>}
              <Button size="sm" variant="outline" className="h-7" disabled={!!busy} onClick={() => run(l.id, async () => feedback(await api().staffUnlinkAccount!(l.id), 'staffLinks.unlinked'))}>
                {busy === l.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('staffLinks.unlink')}
              </Button>
            </div>
          ) : undefined} />
      ))}
      {refusals.map((r) => (
        <AccountRow key={r.id} dim name={r.gameName} tag={`#${r.tagLine}`} tags={<Tag>{t('staffLinks.refusedTag')}</Tag>}
          line={t('staffLinks.refusedLine', { date: fmtDate(r.refusedAt, i18n.language) })} />
      ))}
      {canLink && (seenFirst ? <>{seen}{form}</> : <>{form}{seen}</>)}
      <p className="mt-3 leading-relaxed text-ink-low">{t('staffLinks.rule')}</p>
    </div>
  )
}

/** « Relier à… » on an account of a session sheet that matches nobody of the group. */
export function LinkUnknownButton({ group, account, sessionGameId, busyKeys, onLinked }: {
  group: Group; account: SeenAccount; sessionGameId: string
  /** The row keys (user id, guest:<id>) of the players already in these games: they cannot be this account. */
  busyKeys: ReadonlySet<string>
  onLinked?: () => void
}) {
  const { t } = useTranslation()
  return (
    <AnchoredPanel width={420} ariaLabel={t('staffLinks.unknown.title', { name: account.gameName })} label={t('staffLinks.unknown.button')}
      buttonClassName="h-6 border-brand/70 px-2 text-[11px] font-semibold text-brand">
      {(close) => <LinkUnknownBody group={group} account={account} sessionGameId={sessionGameId} busyKeys={busyKeys} close={close} onLinked={onLinked} />}
    </AnchoredPanel>
  )
}

function LinkUnknownBody({ group, account, sessionGameId, busyKeys, close, onLinked }: {
  group: Group; account: SeenAccount; sessionGameId: string; busyKeys: ReadonlySet<string>; close: () => void; onLinked?: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const feedback = useLinkFeedback()
  const [roster, setRoster] = useState<RosterEntry[] | null>(null)
  const [query, setQuery] = useState('')
  const [pick, setPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A custom game read from the client may lack the tag: asked here (the Riot ID lookup needs it).
  const needsTag = !isRealPuuid(account.puuid) && !account.tagLine
  const [tag, setTag] = useState('')
  const tagLine = account.tagLine ?? (tag.replace(/^#/, '').trim() || null)
  useEffect(() => { void (window.api.groupRosterList ?? window.api.rosterList)(group.id).then((r) => setRoster(r.filter((e) => e.plays)), () => setRoster([])) }, [group.id])
  const keyOf = (e: RosterEntry) => e.userId ?? (e.guestId ? `guest:${e.guestId}` : e.displayName)
  const shown = (roster ?? []).filter((e) => !query.trim() || e.displayName.toLowerCase().includes(query.trim().toLowerCase()))
  const regular = shown.filter((e) => !e.roles.includes('tryout'))
  const trials = shown.filter((e) => e.roles.includes('tryout'))
  const picked = (roster ?? []).find((e) => keyOf(e) === pick) ?? null
  const link = async () => {
    const target = picked && targetOf(picked)
    if (!target) return
    setBusy(true)
    try {
      if (feedback(await linkSeenAccount(group.id, target, account, sessionGameId, tagLine), 'staffLinks.linked')) { invalidateGroupTryouts(group.id); close(); onLinked?.() }
    } finally { setBusy(false) }
  }
  const createTrial = async () => {
    if (!tagLine) return
    setBusy(true)
    try {
      const r = await window.api.guestAdd(group.id, { input: `${account.gameName}#${tagLine}`, lineup: null })
      await window.api.rosterSetRoles(group.id, { guestId: r.guest.id }, ['tryout'])
      invalidateGroupTryouts(group.id)
      toast({ title: t('staffLinks.unknown.trialCreated', { name: account.gameName }) })
      close(); onLinked?.()
    } catch (err) {
      toast({ title: t('staffLinks.errors.generic'), description: (err as Error)?.message, variant: 'destructive' })
    } finally { setBusy(false) }
  }
  const row = (e: RosterEntry) => {
    const k = keyOf(e)
    const inGame = busyKeys.has(k)
    const lineup = e.roles.includes('tryout') ? t('rosterRoles.tryout') : e.roles.includes('starter') ? t('rosterRoles.starter') : e.roles.includes('sub') ? t('rosterRoles.sub') : ''
    return (
      <label key={k} className={cn('mt-0.5 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5', inGame ? 'cursor-not-allowed opacity-40' : 'hover:bg-raised', pick === k && 'bg-brand/10 ring-1 ring-brand/70')}>
        <input type="radio" name="link-target" className="accent-[var(--brand)]" disabled={inGame || busy} checked={pick === k} onChange={() => setPick(k)} />
        <span className="flex-1 truncate font-semibold text-ink-hi">{e.displayName}</span>
        <span className="text-ink-low">{inGame ? t('staffLinks.unknown.inGame') : ''}{e.lane ? `${inGame ? ' · ' : ''}${e.lane}` : ''}</span>
        {lineup && <Tag gold={e.roles.includes('tryout')}>{lineup}</Tag>}
      </label>
    )
  }
  return (
    <div>
      <p className="text-[13px] font-semibold text-ink-hi">{t('staffLinks.unknown.title', { name: `${account.gameName}${account.tagLine ? `#${account.tagLine}` : ''}` })}</p>
      <p className="mt-1 leading-relaxed text-ink-low">{t('staffLinks.unknown.desc')}</p>
      {needsTag && (
        <label className="mt-2 flex items-center gap-2">
          <span className="shrink-0 text-ink-low">{t('staffLinks.unknown.tagLabel', { name: account.gameName })}</span>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="#EUW" aria-label={t('staffLinks.unknown.tagLabel', { name: account.gameName })}
            className="h-8 w-24 rounded-md border border-rule-strong bg-ground/60 px-2 text-xs text-ink-hi placeholder:text-ink-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
        </label>
      )}
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('staffLinks.unknown.search')} aria-label={t('staffLinks.unknown.search')}
        className="mt-2 h-8 w-full rounded-md border border-rule-strong bg-ground/60 px-2 text-xs text-ink-hi placeholder:text-ink-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
      {roster === null ? <Loader2 className="mt-3 h-4 w-4 animate-spin text-ink-low" /> : <>
        {regular.length > 0 && <SectionTitle>{t('staffLinks.unknown.roster')}</SectionTitle>}
        {regular.map(row)}
        {trials.length > 0 && <SectionTitle>{t('staffLinks.unknown.trials')}</SectionTitle>}
        {trials.map(row)}
      </>}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" disabled={busy || !tagLine} onClick={() => void createTrial()} className="text-left text-ink-low hover:text-brand disabled:opacity-50">{t('staffLinks.unknown.createTrial')}</button>
        <div className="flex shrink-0 gap-1.5">
          <Button size="sm" variant="outline" className="h-8" onClick={close}>{t('common.cancel')}</Button>
          <Button size="sm" className="h-8" disabled={!picked || busy || (needsTag && !tagLine)} onClick={() => void link()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : picked ? t('staffLinks.linkTo', { name: picked.displayName }) : t('staffLinks.link')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** The confirmed player's view: the links made to me (Paramètres › Comptes liés). Returns their puuids to the page. */
export function MyStaffLinkedAccounts({ onLoaded, onRefused, title }: {
  onLoaded?: (puuids: string[]) => void; onRefused?: () => void
  /** The web's account page: a heading over the list (nothing at all without a link). */
  title?: boolean
}) {
  const { t, i18n } = useTranslation()
  const feedback = useLinkFeedback()
  const [links, setLinks] = useState<MyStaffLinkedAccount[]>([])
  const [confirm, setConfirm] = useState<MyStaffLinkedAccount | null>(null)
  const load = useCallback(async () => {
    const list = await api().staffLinksMine?.().catch(() => []) ?? []
    setLinks(list)
    onLoaded?.(list.map((l) => l.puuid).filter((p): p is string => !!p))
  }, [onLoaded])
  useEffect(() => { void load() }, [load])
  if (!links.length) return null
  return (
    <>
      {title && <h2 className="text-base font-semibold text-hextech-text-bright">{t('staffLinks.mine.title')}</h2>}
      {links.map((l) => (
        <div key={l.id} className="flex items-center gap-3 rounded-lg border border-brand/60 bg-hextech-elevated px-4 py-3" data-testid="staff-linked-account">
          <Link2 className="h-5 w-5 shrink-0 text-brand" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-hextech-text-bright">{l.gameName}#{l.tagLine}</span>
              <Tag gold>{t('staffLinks.byStaff')}</Tag>
            </div>
            <p className="mt-1 text-xs text-hextech-text-dim">
              {t('staffLinks.mine.line', { name: l.linkedByName ?? t('common.formerMember'), group: l.groupName ?? '—', date: fmtDate(l.linkedAt, i18n.language) })}
              {l.status !== 'verified' && <> · {t(`staffLinks.status.${l.status}`)}</>}
            </p>
          </div>
          <Button size="sm" variant="outline" className="shrink-0" onClick={() => setConfirm(l)}>{t('staffLinks.mine.notMine')}</Button>
        </div>
      ))}
      <ConfirmDialog open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null) }} destructive
        title={t('staffLinks.mine.confirmTitle', { name: confirm ? `${confirm.gameName}#${confirm.tagLine}` : '' })}
        description={t('staffLinks.mine.confirmDesc', { group: confirm?.groupName ?? '—' })}
        confirmLabel={t('staffLinks.mine.confirm')}
        onConfirm={() => { const l = confirm; setConfirm(null); if (l) void api().staffLinkRefuse?.(l.id).then((r) => { if (feedback(r, 'staffLinks.mine.refused')) { void load(); onRefused?.() } }) }} />
    </>
  )
}
