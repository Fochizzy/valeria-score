import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import QRCode from 'react-native-qrcode-svg'

import { theme } from '../constants/theme'
import { buildJoinUrl, getWebOrigin } from '../lib/join-links'
import { Alert } from '../lib/themed-alert'

type JoinQrModalProps = {
  visible: boolean
  joinCode: string | null
  /** Makes this the code of one guest: whoever opens it scores that guest. */
  guest?: { entryId: string; name: string } | null
  onClose: () => void
}

/**
 * Full-screen QR code for the session join link. Everyone at the table scans
 * it with their camera and lands directly in the join flow — no code typing.
 */
export default function JoinQrModal({ visible, joinCode, guest, onClose }: JoinQrModalProps) {
  const joinUrl = joinCode ? buildJoinUrl(joinCode, getWebOrigin(), guest?.entryId) : ''

  if (!joinUrl) {
    return null
  }

  async function copyLink() {
    try {
      await Clipboard.setStringAsync(joinUrl)
      Alert.alert('Copied', `The link for ${guest?.name} has been copied.`)
    } catch {
      Alert.alert('Unable to copy', 'Please try again.')
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <Text style={styles.kicker}>{guest ? 'Scan To Score' : 'Scan To Join'}</Text>

          <View style={styles.qrWrap}>
            <QRCode
              value={joinUrl}
              size={220}
              backgroundColor="#FFFFFF"
              color="#0A0F1E"
            />
          </View>

          <Text style={guest ? styles.guestName : styles.code} numberOfLines={2}>
            {guest ? guest.name : joinCode}
          </Text>
          <Text style={styles.hint}>
            {guest
              ? `Whoever opens this fills in the score for ${guest.name}. It is saved to this guest profile.`
              : 'Point a phone camera here, or type the code in Join Game.'}
          </Text>

          {guest ? (
            <Pressable
              style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
              onPress={() => void copyLink()}
              accessibilityRole="button"
            >
              <Text style={styles.copyButtonText}>Copy Link</Text>
            </Pressable>
          ) : null}

          <Pressable
            style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close QR code"
          >
            <Text style={styles.closeButtonText}>Done</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 8, 18, 0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xxl,
  },

  card: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft,
    padding: theme.spacing.xxl,
  },

  kicker: {
    color: theme.colors.primaryLight,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: theme.spacing.lg,
  },

  qrWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
  },

  code: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 6,
    marginTop: theme.spacing.lg,
  },

  guestName: {
    color: theme.colors.text,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: theme.spacing.lg,
  },

  copyButton: {
    marginTop: theme.spacing.xl,
    marginBottom: -theme.spacing.sm,
    alignSelf: 'stretch',
    alignItems: 'center',
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft,
    paddingVertical: theme.spacing.md,
  },

  copyButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
  },

  hint: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: theme.spacing.sm,
  },

  closeButton: {
    marginTop: theme.spacing.xl,
    alignSelf: 'stretch',
    alignItems: 'center',
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.md,
    paddingVertical: theme.spacing.md,
  },

  closeButtonText: {
    color: '#120F1C',
    fontSize: 14,
    fontWeight: '900',
  },

  pressed: {
    opacity: 0.85,
  },
})
