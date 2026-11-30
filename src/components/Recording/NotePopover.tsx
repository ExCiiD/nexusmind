import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, X } from 'lucide-react'
import { formatMs } from '@/lib/mediaCore'
import { tagLabel } from '@/components/MicroReview/text'
import type { MistakeTag } from '@/lib/ipc'
import { TagAutocomplete } from '@/components/MicroReview/TagAutocomplete'

/**
 * « Prise de note » pop-over (DECISIONS 21/11, spec § 21): opens above the bar on the right, the video paused; the
 * current time, a text (focused), optional tags (the Mistake Lab's), « Entrée enregistre · Échap annule ».
 */
export function NotePopover({ timeSec, tags, onSave, onCancel }: {
  timeSec: number
  tags: MistakeTag[]
  onSave: (note: { text: string; tagSlugs: string[] }) => Promise<void> | void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const [saving, setSaving] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  // Échap closes it wherever the focus is inside (« Entrée enregistre · Échap annule »).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])

  const canSave = text.trim().length > 0 || picked.length > 0
  const save = async () => {
    if (!canSave || saving) return
    setSaving(true)
    try { await onSave({ text: text.trim(), tagSlugs: picked }) } finally { setSaving(false) }
  }
  const active = tags.filter((x) => !x.archivedAt)

  return (
    <div role="dialog" aria-label={t('recording.note.button')} data-testid="note-popover"
      className="absolute bottom-full right-0 z-40 mb-2 w-[420px] max-w-full space-y-2.5 rounded-md border border-rule bg-raised p-4 shadow-[0_8px_24px_rgb(0_0_0/.45)]">
      {/* Direction A (29/11, record-player-3 « Prise de note et repère »). */}
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-ink-hi">{t('recordPlayer.noteAt', { time: formatMs(timeSec * 1000) })}</span>
        <button type="button" onClick={onCancel} aria-label={t('record.player.closeEsc')} title={t('record.player.closeEsc')} className="text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
      </div>
      <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} maxLength={280} rows={3} aria-label={t('recording.note.text')}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); void save() } }}
        placeholder={t('recording.note.placeholder')}
        className="h-16 w-full resize-none rounded-md border border-field bg-ground px-3 py-2 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none" />
      <div className="flex flex-wrap items-center gap-1.5">
        {picked.map((slug) => (
          <span key={slug} className="flex h-6 items-center gap-1 rounded-[4px] border border-rule-strong px-2 text-[12px] text-ink-hi">
            {tagLabel(t, slug, active.find((x) => x.slug === slug)?.label)}
            <button type="button" aria-label={t('microReview.extras.removeTag')} onClick={() => setPicked(picked.filter((x) => x !== slug))}><X className="h-3 w-3" /></button>
          </span>
        ))}
        <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking}
          className="flex h-6 items-center gap-0.5 rounded-[4px] border border-rule px-2 text-[12px] text-ink hover:border-rule-strong hover:text-ink-hi">
          <Plus className="h-3 w-3" />{t('recording.note.tag')}
        </button>
      </div>
      {picking && (
        <div className="space-y-1.5">
          <TagAutocomplete tags={active} autoFocus placeholder={t('recording.note.searchTag')} exclude={new Set(picked)}
            onPick={(x) => setPicked([...picked, x.slug])} />
        </div>
      )}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-ink-low">{t('recording.note.keys')}</span>
        <button type="button" onClick={() => void save()} disabled={!canSave || saving} data-testid="note-save"
          className="flex h-8 items-center rounded-md bg-brand px-4 text-[13px] font-semibold text-ground hover:bg-ink-hi disabled:cursor-not-allowed disabled:opacity-40">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t('recording.note.save')}
        </button>
      </div>
    </div>
  )
}
