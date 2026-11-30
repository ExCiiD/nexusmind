import type { TFunction } from 'i18next'

/** A coaching problem or objective id as words: its translation (coach.problems), else the id spelled out, never « objective-setup ». */
export function problemLabel(t: TFunction, id: string): string {
  const spelled = id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
  return t(`coach.problems.${id}`, { defaultValue: spelled })
}
