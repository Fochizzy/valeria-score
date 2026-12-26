import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useFocusEffect } from '@react-navigation/native'

import { theme } from '../constants/theme'
import { didAppBecomeActive } from '../lib/app-state-refresh'
import {
  acceptInvite,
  declineInvite,
  describeReceivedInvite,
  loadInviteBlocks,
  loadReceivedInvites,
  removeInviteBlock,
  subscribeToInvites,
  type InviteBlock,
  type ReceivedInvite,
} from '../lib/session-invites'
import { setActiveJoinCode, setActiveSessionId } from '../lib/sessions'
import { supabase } from '../lib/supabase'
import { Alert } from '../lib/themed-alert'

/**
 * Tables this player has been invited to. Shows nothing when there are none.
 * Updates live, and reloads whenever the screen or the app comes back.
 */
export default function InviteInbox() {
  const [userId, setUserId] = useState('')
  const [invites, setInvites] = useState<ReceivedInvite[]>([])
  const [blocks, setBlocks] = useState<InviteBlock[]>([])
  const [busyId, setBusyId] = useState('')
  const appStateRef = useRef(AppState.currentState)

  const refresh = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()

      // Only people with an account can be invited.
      if (!session || session.user.is_anonymous) {
        setUserId('')
        setInvites([])
        setBlocks([])
        return
      }

      setUserId(session.user.id)
      const [nextInvites, nextBlocks] = await Promise.all([
        loadReceivedInvites(supabase),
        loadInviteBlocks(supabase),
      ])
      setInvites(nextInvites)
      setBlocks(nextBlocks)
    } catch (error) {
      // The hub works without invitations; the next refresh tries again.
      console.log('Invitations not loaded:', error)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void refresh()
      if (!userId) return
      return subscribeToInvites(supabase, 'invitee_user_id', userId, () => void refresh())
    }, [refresh, userId])
  )

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (didAppBecomeActive(appStateRef.current, nextState)) void refresh()
      appStateRef.current = nextState
    })
    return () => subscription.remove()
  }, [refresh])

  async function handleAccept(invite: ReceivedInvite) {
    try {
      setBusyId(invite.id)
      const table = await acceptInvite(supabase, invite.id)
      await Promise.all([setActiveSessionId(table.sessionId), setActiveJoinCode(table.joinCode)])
      router.push({
        pathname: '/score',
        params: { sessionId: table.sessionId, joinCode: table.joinCode },
      })
    } catch (error: any) {
      Alert.alert('Unable to join', error?.message ?? 'Please try again.')
      void refresh()
    } finally {
      setBusyId('')
    }
  }

  async function decline(invite: ReceivedInvite, blockInviter: boolean) {
    try {
      setBusyId(invite.id)
      await declineInvite(supabase, invite.id, { blockInviter })
    } catch (error: any) {
      Alert.alert('Unable to decline', error?.message ?? 'Please try again.')
    } finally {
      setBusyId('')
      void refresh()
    }
  }

  function handleDecline(invite: ReceivedInvite) {
    Alert.alert(
      'Decline invitation?',
      `You can still join table ${invite.joinCode} with its code. If you block ${invite.inviterName}, you will not see their invitations, and they are not told.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Decline', onPress: () => void decline(invite, false) },
        {
          text: 'Decline and Block',
          style: 'destructive',
          onPress: () => void decline(invite, true),
        },
      ]
    )
  }

  async function handleUnblock(block: InviteBlock) {
    try {
      setBusyId(block.userId)
      await removeInviteBlock(supabase, block.userId)
    } catch (error: any) {
      Alert.alert('Unable to unblock', error?.message ?? 'Please try again.')
    } finally {
      setBusyId('')
      void refresh()
    }
  }

  if (!invites.length && !blocks.length) return null

  return (
    <>
      {invites.map((invite) => {
        const busy = busyId === invite.id
        return (
          <View key={invite.id} style={styles.card} accessibilityLiveRegion="polite">
            <Text style={styles.caption}>Invitation</Text>
            <Text style={styles.title}>{describeReceivedInvite(invite)}</Text>
            {invite.inviterPlayerId ? (
              <Text style={styles.body}>Player ID: {invite.inviterPlayerId}</Text>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                style={({ pressed }) => [
                  styles.acceptButton,
                  pressed && styles.pressed,
                  busy && styles.disabled,
                ]}
                onPress={() => void handleAccept(invite)}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={styles.acceptButtonText}>{busy ? 'Working...' : 'Accept'}</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.link,
                  pressed && styles.pressed,
                  busy && styles.disabled,
                ]}
                onPress={() => handleDecline(invite)}
                disabled={busy}
                accessibilityRole="button"
              >
                <Text style={styles.declineText}>Decline</Text>
              </Pressable>
            </View>
          </View>
        )
      })}

      {blocks.length ? (
        <View style={styles.card}>
          <Text style={styles.caption}>Blocked Invitations</Text>
          {blocks.map((block) => (
            <View key={block.userId} style={styles.blockRow}>
              <Text style={[styles.body, styles.blockName]}>{block.playerName}</Text>
              <Pressable
                onPress={() => void handleUnblock(block)}
                disabled={busyId === block.userId}
                style={({ pressed }) => [
                  styles.link,
                  pressed && styles.pressed,
                  busyId === block.userId && styles.disabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${block.playerName}`}
              >
                <Text style={styles.unblockText}>Unblock</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </>
  )
}

// Same card, caption, button and link as the Current Table card in
// app/create-session.tsx, which this sits above.
const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(25, 18, 43, 0.68)',
    borderRadius: theme.radius.xxl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  caption: {
    color: theme.colors.primaryLight,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 6,
  },

  title: {
    ...theme.typography.headline,
    fontSize: 24,
    marginBottom: 6,
  },

  body: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '700',
  },

  actions: {
    gap: 6,
    marginTop: 8,
  },

  acceptButton: {
    minHeight: 52,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },

  acceptButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },

  link: {
    alignSelf: 'center',
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },

  declineText: {
    color: theme.colors.error,
    fontSize: 14,
    fontWeight: '700',
  },

  blockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },

  blockName: {
    flex: 1,
  },

  unblockText: {
    color: theme.colors.primaryLight,
    fontSize: 14,
    fontWeight: '700',
  },

  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.94,
  },

  disabled: {
    opacity: 0.6,
  },
})
