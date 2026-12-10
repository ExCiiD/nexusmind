import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, MoreHorizontal, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { FollowupResource, TeamFollowup } from './followupTypes'
import { FitList, LinkChip, Panel, useDayMonth } from './followupUi'
import { LineComposer, pointOf, type FollowupCtx } from './followupShared'

/** Notes et ressources (maquette 45-coach-3-notes-ressources): the team notes | the links, each list filling its card. */
export function FollowupNotes({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const [pointId, setPointId] = useState('')
  const notes = [...ctx.data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const openPoints = ctx.data.points.filter((p) => p.status !== 'dropped')

  return (
    <div className="grid gap-3 md:min-h-0 md:flex-1 md:grid-cols-2" data-testid="followup-notes">
      <Panel grow title={t('followup.notes.title')} meta={t('followup.notes.count', { count: notes.length })} className="md:min-h-0">
        {notes.length === 0 ? <p className="flex-1 text-[13px] text-ink">{t('followup.empty.notes')}</p> : (
          <FitList more={(n) => t('followup.notes.moreAll', { n })}>
            {notes.map((n) => {
              const p = pointOf(ctx.data, n.pointId)
              return (
                <div key={n.id} className="flex min-h-10 items-center gap-3 border-b border-rule py-1.5">
                  <span className="w-11 shrink-0 text-[12px] tabular-nums text-ink-low">{dm(n.createdAt)}</span>
                  <p className="min-w-0 flex-1 text-[14px] text-ink-hi">{n.body}</p>
                  {p && <LinkChip>{t('followup.linkPoint', { title: p.title })}</LinkChip>}
                  {ctx.canEdit && <RowMenu label={t('followup.notes.delete')} onDelete={() => void ctx.f.run('teamFollowupDeleteNote', n.id)} disabled={!ctx.f.can('teamFollowupDeleteNote')} />}
                </div>
              )
            })}
          </FitList>
        )}
        {ctx.canEdit && (
          <LineComposer placeholder={t('followup.notes.placeholder')} action={t('common.add')} disabled={!ctx.f.can('teamFollowupAddNote')}
            extra={openPoints.length > 0 && (
              <Select value={pointId || 'none'} onValueChange={(v) => setPointId(v === 'none' ? '' : v)}>
                <SelectTrigger aria-label={t('followup.notes.linkTo')} className="h-9 w-28 shrink-0 text-[13px] min-[1200px]:w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('followup.notes.noPoint')}</SelectItem>
                  {openPoints.map((p) => <SelectItem key={p.id} value={p.id}>{p.title}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            onSubmit={async (body) => { const ok = await ctx.f.run('teamFollowupAddNote', ctx.groupId, { body, pointId: pointId || null }); if (ok) setPointId(''); return ok }} />
        )}
      </Panel>

      <ResourcesPanel ctx={ctx} />
    </div>
  )
}

export function ResourcesPanel({ ctx, title, readOnly }: { ctx: FollowupCtx; title?: string; readOnly?: boolean }) {
  const { t } = useTranslation()
  const resources = [...ctx.data.resources].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const edit = ctx.canEdit && !readOnly
  return (
    <Panel grow title={title ?? t('followup.resources.title')} meta={t('followup.resources.meta')} className="md:min-h-0" testId="followup-resources">
      {resources.length === 0 ? <p className="flex-1 text-[13px] text-ink">{t('followup.empty.resources')}</p> : (
        <FitList more={(n) => t('followup.resources.more', { n })}>
          {resources.map((r) => <ResourceRow key={r.id} r={r} data={ctx.data} onDelete={edit ? () => void ctx.f.run('teamFollowupDeleteResource', r.id) : undefined}
            onOpen={readOnly ? () => void ctx.f.run('teamFollowupMarkResourceSeen', r.id) : undefined} />)}
        </FitList>
      )}
      {edit && (
        <LineComposer placeholder={t('followup.resources.placeholder')} action={t('followup.resources.add')} disabled={!ctx.f.can('teamFollowupAddResource')}
          onSubmit={async (url) => {
            const clean = /^https?:\/\//i.test(url) ? url : `https://${url}`
            try { new URL(clean) } catch { return false }
            return ctx.f.run('teamFollowupAddResource', ctx.groupId, { url: clean, title: null, pointId: null, noteId: null })
          }} />
      )}
    </Panel>
  )
}

function ResourceRow({ r, data, onDelete, onOpen }: { r: FollowupResource; data: TeamFollowup; onDelete?: () => void; onOpen?: () => void }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const p = pointOf(data, r.pointId)
  const note = r.noteId ? data.notes.find((n) => n.id === r.noteId) : null
  const Icon = r.kind === 'youtube' ? Play : ExternalLink
  return (
    <div className="flex min-h-[3.25rem] items-center gap-3 border-b border-rule py-1.5">
      <Icon className={cn('h-4 w-4 shrink-0 text-[var(--series-gold)]', r.kind === 'youtube' && 'fill-[var(--series-gold)]')} aria-hidden />
      <div className="min-w-0 flex-1">
        <a href={r.url} target="_blank" rel="noreferrer" onClick={onOpen} className="block truncate text-[14px] font-semibold text-ink-hi hover:underline">{r.title}</a>
        <p className="text-[12px] text-ink-low">{[r.host, r.durationMin != null ? t('followup.minutes', { n: r.durationMin }) : null].filter(Boolean).join(' · ')}</p>
      </div>
      {p ? <LinkChip>{t('followup.linkPoint', { title: p.title })}</LinkChip> : note ? <LinkChip>{t('followup.linkNote', { date: dm(note.createdAt) })}</LinkChip> : null}
      {onDelete && <RowMenu label={t('followup.resources.delete')} onDelete={onDelete} />}
    </div>
  )
}

/** « … » on a row: one action, delete, asked twice. */
function RowMenu({ label, onDelete, disabled }: { label: string; onDelete: () => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const [confirm, setConfirm] = useState(false)
  return (
    <Button size="sm" variant="ghost" className={cn('h-7 shrink-0 border border-rule', confirm ? 'text-fatale' : 'w-8 px-0')} aria-label={label} disabled={disabled}
      onBlur={() => setConfirm(false)} onClick={() => (confirm ? onDelete() : setConfirm(true))}>
      {confirm ? t('followup.confirmDelete') : <MoreHorizontal className="h-3.5 w-3.5" />}
    </Button>
  )
}
