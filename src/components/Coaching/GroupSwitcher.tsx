import { useTranslation } from 'react-i18next'
import { Users } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import type { Group } from '@/lib/collab'
import { useActiveGroupStore } from '@/store/useActiveGroupStore'
import { GroupLogo } from './GroupLogo'

/**
 * The group picker of the Coaching & Management and Stats collectives page
 * headers: one choice for every tab of both pages (useActiveGroupStore).
 * The list scrolls past a handful of groups.
 */
export function GroupSwitcher({ groups, active }: { groups: Group[]; active: Group | null }) {
  const { t } = useTranslation()
  const setGroupId = useActiveGroupStore((s) => s.setGroupId)
  if (!active) return null

  const label = (g: Group) => (
    <span className="flex min-w-0 items-center gap-2">
      <GroupLogo group={g} className="h-5 w-5 rounded text-xs" />
      <span className="truncate text-ink-hi">{g.name}</span>{' '}
      <span className="shrink-0 text-xs font-medium text-ink-low">· {t(`coaching.roles.${g.myRole}`)}</span>
    </span>
  )

  return (
    // Refonte v2 (lot 4): full width on a phone (it used to leave the screen), 40 px high.
    <div className="flex w-full min-w-0 items-center gap-2 md:w-auto">
      <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-low">
        <Users className="h-3.5 w-3.5" aria-hidden />{t('coaching.switcher.label')}
      </span>
      {groups.length > 1 ? (
        <Select value={active.id} onValueChange={setGroupId}>
          <SelectTrigger className="h-10 min-w-0 flex-1 md:h-9 md:w-64 md:flex-none" aria-label={t('coaching.switcher.label')}>{label(active)}</SelectTrigger>
          <SelectContent className="max-h-80">
            {groups.map((g) => (
              <SelectItem key={g.id} value={g.id}>
                <span className="flex items-center gap-2">
                  <GroupLogo group={g} className="h-5 w-5 rounded text-xs" />
                  {g.name}{' '}
                  <span className="text-xs text-ink-low">· {t(`coaching.kinds.${g.kind}`)} · {t(`coaching.roles.${g.myRole}`)}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <div className="flex h-10 min-w-0 flex-1 items-center rounded-md border border-rule px-3 text-sm md:h-9 md:max-w-64 md:flex-none">{label(active)}</div>
      )}
    </div>
  )
}
