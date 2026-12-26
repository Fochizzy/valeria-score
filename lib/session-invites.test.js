import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  acceptInvite,
  declineInvite,
  describeReceivedInvite,
  invitePlayer,
  loadReceivedInvites,
  loadSentInvites,
  subscribeToInvites,
} from './session-invites.ts'

function clientReturning(data, error = null) {
  const calls = []
  return {
    calls,
    rpc: async (name, args) => {
      calls.push([name, args])
      return { data, error }
    },
  }
}

test('an invitation reads "X invited you to table CODE"', async () => {
  const [invite] = await loadReceivedInvites(
    clientReturning([{ invite_id: 'i1', join_code: 'ABC123', inviter_name: ' Hannah ', inviter_player_id: null }])
  )
  assert.equal(describeReceivedInvite(invite), 'Hannah invited you to table ABC123')
})

test('accepting returns the table to open and never blocks the sender', async () => {
  const client = clientReturning({ status: 'accepted', id: 's1', join_code: 'ABC123', created_by: 'h' })
  assert.deepEqual(await acceptInvite(client, 'i1'), { sessionId: 's1', joinCode: 'ABC123' })
  assert.deepEqual(client.calls, [
    ['respond_to_session_invite', { p_invite_id: 'i1', p_accept: true, p_block_inviter: false }],
  ])
  await assert.rejects(acceptInvite(clientReturning(null), 'i1'), /Could not open that table/)
})

test('declining only blocks when asked', async () => {
  const client = clientReturning({ status: 'declined' })
  await declineInvite(client, 'i1')
  await declineInvite(client, 'i1', { blockInviter: true })
  assert.deepEqual(client.calls.map(([, args]) => args.p_block_inviter), [false, true])
})

test('the host list drops rows it cannot show, and server errors reach the caller', async () => {
  const invites = await loadSentInvites(
    clientReturning([
      { invite_id: 'i1', player_name: 'Marcus', public_player_id: 'MARCUS', status: 'pending' },
      { invite_id: 'i2', player_name: '', public_player_id: null, status: 'declined' },
      { invite_id: 'i3', status: 'something-new' },
    ]),
    's1'
  )
  assert.deepEqual(invites, [
    { id: 'i1', playerName: 'Marcus', publicPlayerId: 'MARCUS', status: 'pending' },
    { id: 'i2', playerName: 'Player', publicPlayerId: null, status: 'declined' },
  ])
  await assert.rejects(invitePlayer(clientReturning(null, new Error('full')), 's1', 'u1'), /full/)
})

test('subscribing filters to one person or table and cleans up', () => {
  const seen = {}
  const channel = {
    on(type, spec, handler) {
      Object.assign(seen, { type, spec, handler })
      return channel
    },
    subscribe: () => channel,
  }
  let removed = null
  const stop = subscribeToInvites(
    { channel: () => channel, removeChannel: async (value) => { removed = value } },
    'invitee_user_id',
    'u1',
    () => {}
  )
  assert.equal(seen.spec.filter, 'invitee_user_id=eq.u1')
  stop()
  assert.equal(removed, channel)
})

test('no screen asks for another player\'s password', () => {
  for (const file of ['../app/guest-player.tsx', './addable-profile-search.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /password|secureTextEntry|add_player_to_session_verified/i, file)
  }
})
