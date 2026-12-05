/**
 * Under a task's title (05/12, DECISIONS « Demandes de POV et de review »):
 *  - a POV request, for the player it is assigned to: a link to the game when it is still on this PC (its Review, where
 *    « Fichier, clips et YouTube » sends the recording to YouTube; the request then closes by itself), else a note;
 *  - a review request: what the player wants reviewed and at which timers, and the game's video when they shared it.
 * Also `useMarkTasksOpened`: the tasks assigned to me that I see are marked opened (no Discord reminder for them).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ExternalLink, Video } from 'lucide-react'
import type { Task } from '@/lib/teamOps'
import { youtubeAt } from '@/lib/taskRequestsCore'

const marked = new Set<string>()

/** Marks opened, once per session, the open tasks assigned to me among `tasks`. */
export function useMarkTasksOpened(tasks: ReadonlyArray<Pick<Task, 'id' | 'assigneeId' | 'status'> & { openedAt?: string | null }> | null | undefined, myUserId: string | null | undefined) {
  const key = (tasks ?? []).filter((x) => x.assigneeId === myUserId && x.status === 'open' && !x.openedAt && !marked.has(x.id)).map((x) => x.id).join(',')
  useEffect(() => {
    if (!key) return
    for (const id of key.split(',')) {
      marked.add(id)
      void window.api.tasksMarkOpened(id).catch(() => { marked.delete(id) })
    }
  }, [key])
}

export function TaskRequestDetails({ task, myUserId }: { task: Task; myUserId: string | null | undefined }) {
  const { t } = useTranslation()
  const matchId = task.payload?.matchId
  const [local, setLocal] = useState<{ gameId: string; onYoutube: boolean } | null | undefined>(undefined)
  const [video, setVideo] = useState<string | null>(null)

  useEffect(() => {
    if (task.kind !== 'pov_request' || task.assigneeId !== myUserId || !matchId) return
    const find = window.api.findGameByMatch
    if (!find) { setLocal(null); return }
    let alive = true
    find(matchId).then((g) => { if (alive) setLocal(g) }).catch(() => { if (alive) setLocal(null) })
    return () => { alive = false }
  }, [task.kind, task.assigneeId, myUserId, matchId])

  useEffect(() => {
    // Cyber TR3 (05/12): the requester is created_by, which only request_review sets for a review request (trigger
    // tasks_guard_marks), not payload.playerId.
    const player = task.createdBy
    if (task.kind !== 'review_request' || !player || !matchId) return
    let alive = true
    window.api.gameVodLinks(player, [matchId]).then((l) => { if (alive) setVideo(l[0]?.youtubeVideoId ?? null) }).catch(() => {})
    return () => { alive = false }
  }, [task.kind, task.createdBy, matchId])

  if (task.kind === 'pov_request' && task.assigneeId === myUserId && task.status === 'open') {
    if (local === undefined) return null
    return local ? (
      <Link to={`/review?gameId=${encodeURIComponent(local.gameId)}&tab=review&part=video`} className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-link hover:underline" data-testid="pov-game-link">
        <Video className="h-3 w-3" />{t('taskRequests.openGame')}
      </Link>
    ) : <p className="mt-0.5 text-[12px] text-ink-low">{t('taskRequests.notOnPc')}</p>
  }
  if (task.kind === 'review_request' && task.payload?.message) {
    return (
      <div className="mt-1 space-y-1">
        <p className="whitespace-pre-line rounded-md bg-raised/60 px-2.5 py-1.5 text-[12.5px] leading-snug text-ink">{task.payload.message}</p>
        {video && (
          <a href={youtubeAt(video, null)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-semibold text-link hover:underline">
            <Video className="h-3 w-3" />{t('taskRequests.video')}<ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    )
  }
  return null
}
