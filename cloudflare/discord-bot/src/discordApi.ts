/** Thin helpers over Discord's REST + Interactions response shapes. */

export const InteractionResponseType = {
  PONG: 1,
  CHANNEL_MESSAGE_WITH_SOURCE: 4,
} as const

export const InteractionCallbackFlags = {
  EPHEMERAL: 1 << 6,
} as const

/** A reply only the invoking user sees — used for link codes, errors, and
 *  anything personal (never for team-wide info like /calendar). */
export function ephemeralReply(content: string) {
  return jsonResponse({ type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { content, flags: InteractionCallbackFlags.EPHEMERAL } })
}

/** A reply visible to the whole channel — team-wide info commands. */
export function publicReply(content: string) {
  return jsonResponse({ type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { content } })
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Opens (or reuses) the direct-message channel with a Discord user and
 *  posts there. Someone who doesn't accept DMs from this bot's servers just
 *  doesn't get it: false, logged, never thrown. */
export async function sendDirectMessage(botToken: string, discordUserId: string, content: string, components?: unknown[]): Promise<boolean> {
  const res = await fetch('https://discord.com/api/v10/users/@me/channels', {
    method: 'POST',
    headers: { Authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ recipient_id: discordUserId }),
  })
  if (!res.ok) {
    console.error('[discord-bot] open DM failed', res.status, await res.text().catch(() => ''))
    return false
  }
  const channel = (await res.json().catch(() => null)) as { id?: string } | null
  if (!channel?.id) return false
  // A DM never pings anyone, whatever its text (CyberSecurity, beta.14).
  await postChannelMessage(botToken, channel.id, content, { noMentions: true, components })
  return true
}

/** Posts a message to a channel using the bot token — used by the
 *  reminder cron (not a reply to an interaction, so it needs the full
 *  REST API rather than an interaction response). */
export async function postChannelMessage(botToken: string, channelId: string, content: string, opts: { noMentions?: boolean; suppressEmbeds?: boolean; imageUrl?: string; components?: unknown[] } = {}): Promise<string | null> {
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      content,
      ...(opts.noMentions ? { allowed_mentions: { parse: [] } } : {}),
      // 4 = SUPPRESS_EMBEDS: no link preview fetched by Discord.
      ...(opts.suppressEmbeds ? { flags: 4 } : {}),
      // 06/12: one picture shown under the text (the weekly awards header), from our own site.
      ...(opts.imageUrl ? { embeds: [{ image: { url: opts.imageUrl } }] } : {}),
      // 07/12: buttons (the « Tu vas mieux ? » answers).
      ...(opts.components ? { components: opts.components } : {}),
    }),
  })
  if (!res.ok) {
    console.error('[discord-bot] postChannelMessage failed', res.status, await res.text().catch(() => ''))
    return null
  }
  // The new message's id, or '' when Discord answered without one (posted all the same: test `=== null` for failure).
  const body = await res.json().catch(() => ({})) as { id?: unknown }
  return typeof body.id === 'string' ? body.id : ''
}

/**
 * 05/12: a message with one attached picture (the weekly award card), shown inline by Discord. Same answer as
 * postChannelMessage: the message id, '' when posted without one, null on failure (logged, never thrown).
 */
export async function postChannelMessageWithFile(
  botToken: string,
  channelId: string,
  content: string,
  file: { name: string; type: string; bytes: ArrayBuffer },
  opts: { noMentions?: boolean } = {},
): Promise<string | null> {
  const form = new FormData()
  form.append('payload_json', JSON.stringify({
    content,
    attachments: [{ id: 0, filename: file.name }],
    ...(opts.noMentions ? { allowed_mentions: { parse: [] } } : {}),
  }))
  form.append('files[0]', new Blob([file.bytes], { type: file.type }), file.name)
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bot ${botToken}` },
    body: form,
  })
  if (!res.ok) {
    console.error('[discord-bot] postChannelMessageWithFile failed', res.status, await res.text().catch(() => ''))
    return null
  }
  const body = await res.json().catch(() => ({})) as { id?: unknown }
  return typeof body.id === 'string' ? body.id : ''
}

/** Deletes one of the bot's messages. True when it is gone, including when it was already deleted (404). */
export async function deleteChannelMessage(botToken: string, channelId: string, messageId: string): Promise<boolean> {
  const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${messageId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bot ${botToken}` },
  })
  if (res.ok || res.status === 404) return true
  console.error('[discord-bot] deleteChannelMessage failed', res.status)
  return false
}
