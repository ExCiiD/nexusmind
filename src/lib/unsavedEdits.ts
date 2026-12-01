/**
 * 02/12/2026 (automatic updates): what is open and unsaved in the window, reported to the main process so a silent
 * update never restarts the app over it. Two sources: pages that know they are dirty (review notes…) call
 * setUnsavedEdit, and any focused text field the user has typed in counts until it loses focus.
 */
const dirty = new Map<string, boolean>()
let typingIn: string | null = null
let reported: string | null | undefined

function report(): void {
  const first = [...dirty].find(([, d]) => d)?.[0] ?? typingIn
  if (first === reported) return
  reported = first
  try { window.api?.reportUnsavedEdit?.(first) } catch { /* web build: nothing to report */ }
}

/** A page's own dirty state (key: what it is, e.g. "review notes"). */
export function setUnsavedEdit(key: string, isDirty: boolean): void {
  if (isDirty) dirty.set(key, true)
  else dirty.delete(key)
  report()
}

const isEditable = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  (el.isContentEditable || el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(el.type)))

/** Installs the focused-field watcher once; returns its removal. */
export function watchFocusedEdits(doc: Document = document): () => void {
  const onInput = (e: Event) => {
    if (!isEditable(e.target)) return
    typingIn = 'text field'
    report()
  }
  const onFocusOut = (e: FocusEvent) => {
    if (!isEditable(e.target)) return
    typingIn = null
    report()
  }
  doc.addEventListener('input', onInput, true)
  doc.addEventListener('focusout', onFocusOut, true)
  return () => {
    doc.removeEventListener('input', onInput, true)
    doc.removeEventListener('focusout', onFocusOut, true)
  }
}
