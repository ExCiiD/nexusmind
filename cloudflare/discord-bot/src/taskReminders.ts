/**
 * 05/12 (DECISIONS « Demandes de POV et de review »): a task assigned in Ascend and not opened 72 h after it was sent
 * is reminded once on Discord: by direct message when the assignee linked their Discord account (/link-me), else in
 * the group's notify channel, by name, without a ping. Marked before posting (discord_reminded_at, service role only),
 * so a failed post is never repeated in a loop. Silent while migration 20261205170000 is not applied.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { TASK_REMINDER_AFTER_MS, taskReminderText } from '../../../src/lib/taskRequestsCore'
import { plainDiscordText } from '../../../src/lib/discordBotCore'
import { postChannelMessage, sendDirectMessage } from './discordApi'

export async function remindUnopenedTasks(
  sb: SupabaseClient,
  botToken: string,
  channelOfGroup: (groupId: string) => string | null,
  now: Date,
): Promise<number> {
  const before = new Date(now.getTime() - TASK_REMINDER_AFTER_MS).toISOString()
  const { data, error } = await sb.from('tasks')
    .select('id, group_id, title, kind, assignee_id')
    .eq('status', 'open').is('opened_at', null).is('discord_reminded_at', null).not('assignee_id', 'is', null)
    .lte('created_at', before).limit(50)
  if (error) {
    if (error.code !== '42703') console.error('[discord-bot] task reminders', error.message)
    return 0
  }
  let sent = 0
  for (const task of (data ?? []) as Array<{ id: string; group_id: string; title: string; kind: string | null; assignee_id: string }>) {
    const { data: marked } = await sb.from('tasks').update({ discord_reminded_at: now.toISOString() })
      .eq('id', task.id).is('discord_reminded_at', null).select('id')
    if (!marked || marked.length === 0) continue
    const [{ data: group }, { data: link }, { data: member }] = await Promise.all([
      sb.from('groups').select('name').eq('id', task.group_id).maybeSingle(),
      sb.from('discord_user_links').select('discord_user_id').eq('user_id', task.assignee_id).maybeSingle(),
      sb.from('group_members').select('display_name').eq('group_id', task.group_id).eq('user_id', task.assignee_id).maybeSingle(),
    ])
    const groupName = (group?.name as string | undefined) ?? null
    // Cyber TR2: the title in the direct message only; the group's channel gets the kind of task, never its title.
    const dm = taskReminderText(task.title, groupName, task.kind)
    if (link?.discord_user_id && await sendDirectMessage(botToken, String(link.discord_user_id), dm)) { sent++; continue }
    const channel = channelOfGroup(task.group_id)
    if (!channel) continue
    const who = plainDiscordText(member?.display_name ?? '?', 40)
    if (await postChannelMessage(botToken, channel, `${who} · ${taskReminderText(null, groupName, task.kind)}`, { noMentions: true }) !== null) sent++
  }
  return sent
}
