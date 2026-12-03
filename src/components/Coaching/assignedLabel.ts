import { CUSTOM_OBJECTIVE_ID, type AssignedObjective } from '@/lib/collab'

/**
 * What an assigned objective is called (03/12, « Objectif personnalisé à assigner »): the text the coach wrote when
 * there is one (customLabel, objectiveIds is then ['custom']), else the fundamentals' labels.
 */
export function assignedLabels(a: Pick<AssignedObjective, 'objectiveIds' | 'customLabel'>, label: (id: string) => string): string[] {
  const custom = a.customLabel?.trim()
  return custom ? [custom] : a.objectiveIds.filter((id) => id !== CUSTOM_OBJECTIVE_ID).map(label)
}

/** A written objective has no automatic measure: it cannot start a session on a fundamental. */
export const isCustomAssignment = (a: Pick<AssignedObjective, 'customLabel'>) => !!a.customLabel?.trim()

export const CUSTOM_OBJECTIVE_MIN = 3
export const CUSTOM_OBJECTIVE_MAX = 120

/**
 * What the coach's field sends: a fundamental when the text is exactly one of the list's labels (picked or typed),
 * else the written text as a custom objective. Null when the text is empty; 'tooShort' under 3 characters.
 */
export function resolveAssignInput(text: string, objectives: Array<{ id: string; label: string }>, pickedId: string | null):
  { objectiveIds: string[]; customLabel: string | null } | 'empty' | 'tooShort' {
  const v = text.trim()
  if (!v) return 'empty'
  const picked = pickedId ? objectives.find((o) => o.id === pickedId) : undefined
  const match = picked && picked.label === v ? picked : objectives.find((o) => o.label.toLowerCase() === v.toLowerCase())
  if (match) return { objectiveIds: [match.id], customLabel: null }
  if (v.length < CUSTOM_OBJECTIVE_MIN) return 'tooShort'
  return { objectiveIds: [], customLabel: v.slice(0, CUSTOM_OBJECTIVE_MAX) }
}
