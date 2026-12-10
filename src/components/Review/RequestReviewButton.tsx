/**
 * « Demander une review » (05/12/2026, DECISIONS 05/12 « Demandes de POV et de review »): from a game's Review or its
 * recording, the player asks their coach to review it. The form asks « Qu'est-ce que tu veux que le coach revoie en
 * particulier, et à quel timer de la game ? »; a click on one of the game's tagged mistakes or events adds its timer and
 * label to the text, which stays editable. Sent as a task to the group's coach(es) (public.request_review), who are
 * notified in Ascend and reminded on Discord after 72 h unopened. Hidden when I play in no group, or the game has no
 * Riot match id (a game the coach could never find).
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useCollab } from '@/hooks/useCollab'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey } from '@/lib/collab'
import { appendPrefill, gameLabelOf, reviewPrefillLine } from '@/lib/taskRequestsCore'
import { championLabel } from '@/lib/statsInsights'
import { laneLabel } from '@/lib/laneLabel'
import { cn } from '@/lib/utils'

interface Moment { key: string; sec: number; label: string; auto: boolean }

export function RequestReviewButton({ gameId, className }: { gameId: string; className?: string }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const { groups } = useCollab()
  // The groups where I play (the owner or a coach who also plays included).
  const myGroups = useMemo(() => groups.filter((g) => g.myRole === 'player' || (g.myRole === 'owner' && g.myAlsoPlays === true)), [groups])
  const [game, setGame] = useState<{ matchId: string; label: string } | null>(null)
  const [open, setOpen] = useState(false)
  const [moments, setMoments] = useState<Moment[]>([])
  const [text, setText] = useState('')
  const [groupId, setGroupId] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let alive = true
    setGame(null)
    window.api.getGameContext(gameId).then((ctx) => {
      const g = ctx?.game
      if (!alive || !g?.matchId) return
      setGame({ matchId: String(g.matchId), label: gameLabelOf(championLabel(g.champion ?? ''), laneLabel(g.role) ?? null, g.gameEndAt ?? g.createdAt ?? Date.now(), i18n.language) })
    }).catch(() => { /* no button */ })
    return () => { alive = false }
  }, [gameId, i18n.language])

  useEffect(() => {
    if (!open) return
    let alive = true
    window.api.listMistakesByGame(gameId).then((list) => {
      if (!alive) return
      setMoments(list
        .map((m) => ({ key: m.id, sec: m.gameTimeSec, label: m.tag?.label ?? '', auto: m.autoDetected }))
        .filter((m) => m.label)
        .sort((a, b) => a.sec - b.sec))
    }).catch(() => setMoments([]))
    return () => { alive = false }
  }, [open, gameId])

  useEffect(() => { if (!groupId && myGroups[0]) setGroupId(myGroups[0].id) }, [myGroups, groupId])

  if (!game || myGroups.length === 0) return null

  const send = async () => {
    if (!text.trim() || !groupId) return
    setSending(true)
    try {
      const n = await window.api.tasksRequestReview(groupId, { matchId: game.matchId, label: game.label, message: text.trim() })
      toast({ title: t('requestReview.sent', { count: n }) })
      setOpen(false); setText('')
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setSending(false) }
  }

  return (
    <>
      <Button size="sm" variant="outline" className={cn('h-8 gap-1.5', className)} onClick={() => setOpen(true)} data-testid="request-review">
        <MessageSquarePlus className="h-3.5 w-3.5" />{t('requestReview.button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('requestReview.title', { game: game.label })}</DialogTitle>
            <DialogDescription>{t('requestReview.desc')}</DialogDescription>
          </DialogHeader>
          {myGroups.length > 1 && (
            // Audit v2 (07/12): the shared Radix Select, no native <select>.
            <div className="flex items-center gap-2 text-xs text-ink">
              <span id="request-review-group">{t('requestReview.group')}</span>
              <Select value={groupId} onValueChange={setGroupId}>
                <SelectTrigger className="h-8 w-56 text-xs" aria-labelledby="request-review-group"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {myGroups.map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {moments.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs text-ink-low">{t('requestReview.moments')}</p>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {moments.map((m) => (
                  <button key={m.key} type="button" onClick={() => setText((x) => appendPrefill(x, reviewPrefillLine(m.sec, m.label)))}
                    className="rounded-full border border-rule px-2.5 py-1 text-[11px] text-ink hover:border-rule-strong hover:text-ink-hi">
                    <span className="font-mono text-brand">{reviewPrefillLine(m.sec, m.label).split(' — ')[0]}</span> {m.label}
                    {m.auto && <span className="ml-1 text-[10px] uppercase text-ink-low">{t('requestReview.auto')}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="block text-sm font-medium text-ink-hi" htmlFor="request-review-text">{t('requestReview.question')}</label>
          <Textarea id="request-review-text" rows={6} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('requestReview.placeholder')} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>{t('requestReview.cancel')}</Button>
            <Button onClick={send} disabled={sending || !text.trim()}>
              {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t('requestReview.send')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
