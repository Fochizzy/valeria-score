// Invitations to a table (supabase/migrations: session_invites). The host
// invites a registered player; that player accepts or declines in their own
// app. Every call takes the Supabase client, so this file runs under
// `node --test` without React Native.

import type { SupabaseClient } from '@supabase/supabase-js'

export type InviteClient = Pick<SupabaseClient, 'rpc'>
type InviteRealtimeClient = Pick<SupabaseClient, 'channel' | 'removeChannel'>

export type SentInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired'

export type SentInvite = {
  id: string
  playerName: string
  publicPlayerId: string | null
  status: SentInviteStatus
}

export type ReceivedInvite = {
  id: string
  joinCode: string
  inviterName: string
  inviterPlayerId: string | null
}

export type AcceptedInvite = {
  sessionId: string
  joinCode: string
}

export type InviteBlock = {
  userId: string
  playerName: string
}

const SENT_STATUSES: readonly string[] = ['pending', 'accepted', 'declined', 'expired']

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function rows(data: unknown): Record<string, unknown>[] {
  return Array.isArray(data)
    ? data.filter((row) => Boolean(row) && typeof row === 'object')
    : []
}

export function parseSentInvites(data: unknown): SentInvite[] {
  return rows(data)
    .filter((row) => text(row.invite_id) && SENT_STATUSES.includes(text(row.status)))
    .map((row) => ({
      id: text(row.invite_id),
      playerName: text(row.player_name) || 'Player',
      publicPlayerId: text(row.public_player_id) || null,
      status: text(row.status) as SentInviteStatus,
    }))
}

export function parseReceivedInvites(data: unknown): ReceivedInvite[] {
  return rows(data)
    .filter((row) => text(row.invite_id))
    .map((row) => ({
      id: text(row.invite_id),
      joinCode: text(row.join_code),
      inviterName: text(row.inviter_name) || 'A player',
      inviterPlayerId: text(row.inviter_player_id) || null,
    }))
}

export function describeReceivedInvite(invite: ReceivedInvite) {
  return `${invite.inviterName} invited you to table ${invite.joinCode}`
}

export function describeSentInviteStatus(status: SentInviteStatus) {
  switch (status) {
    case 'pending':
      return 'Waiting for an answer'
    case 'accepted':
      return 'Joined'
    case 'declined':
      return 'Declined'
    case 'expired':
      return 'Expired'
  }
}

export async function invitePlayer(
  client: InviteClient,
  sessionId: string,
  targetUserId: string
): Promise<void> {
  if (!sessionId) throw new Error('Missing session id')
  if (!targetUserId) throw new Error('Missing player')

  const { error } = await client.rpc('invite_player_to_session', {
    p_session_id: sessionId,
    p_target_user_id: targetUserId,
  })
  if (error) throw error
}

export async function loadSentInvites(
  client: InviteClient,
  sessionId: string
): Promise<SentInvite[]> {
  if (!sessionId) return []
  const { data, error } = await client.rpc('list_session_invites', { p_session_id: sessionId })
  if (error) throw error
  return parseSentInvites(data)
}

export async function cancelInvite(client: InviteClient, inviteId: string): Promise<void> {
  const { error } = await client.rpc('cancel_session_invite', { p_invite_id: inviteId })
  if (error) throw error
}

export async function loadReceivedInvites(client: InviteClient): Promise<ReceivedInvite[]> {
  const { data, error } = await client.rpc('list_my_session_invites')
  if (error) throw error
  return parseReceivedInvites(data)
}

export async function acceptInvite(
  client: InviteClient,
  inviteId: string
): Promise<AcceptedInvite> {
  const { data, error } = await client.rpc('respond_to_session_invite', {
    p_invite_id: inviteId,
    p_accept: true,
    p_block_inviter: false,
  })
  if (error) throw error

  const result = (data ?? {}) as Record<string, unknown>
  const sessionId = text(result.id)
  const joinCode = text(result.join_code)
  if (text(result.status) !== 'accepted' || !sessionId || !joinCode) {
    throw new Error('Could not open that table. Ask the host for the join code.')
  }
  return { sessionId, joinCode }
}

export async function declineInvite(
  client: InviteClient,
  inviteId: string,
  options: { blockInviter?: boolean } = {}
): Promise<void> {
  const { error } = await client.rpc('respond_to_session_invite', {
    p_invite_id: inviteId,
    p_accept: false,
    p_block_inviter: Boolean(options.blockInviter),
  })
  if (error) throw error
}

export async function loadInviteBlocks(client: InviteClient): Promise<InviteBlock[]> {
  const { data, error } = await client.rpc('list_invite_blocks')
  if (error) throw error
  return rows(data)
    .filter((row) => text(row.user_id))
    .map((row) => ({
      userId: text(row.user_id),
      playerName: text(row.player_name) || 'Player',
    }))
}

export async function removeInviteBlock(client: InviteClient, userId: string): Promise<void> {
  const { error } = await client.rpc('remove_invite_block', { p_user_id: userId })
  if (error) throw error
}

/**
 * Calls back when an invitation changes: one of this user's own
 * (`invitee_user_id`), or one for a table they host (`session_id`). The rows
 * realtime sends carry ids only, so callers reload the list.
 */
export function subscribeToInvites(
  client: InviteRealtimeClient,
  column: 'invitee_user_id' | 'session_id',
  value: string,
  onChange: () => void
): () => void {
  if (!value) return () => {}

  const channel = client
    .channel(`session_invites:${column}:${value}:${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'session_invites',
        filter: `${column}=eq.${value}`,
      },
      onChange
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}
