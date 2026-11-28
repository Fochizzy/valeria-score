import { Pressable, Text, View } from 'react-native'

import { createSessionSharedStyles as styles } from './create-session-shared-styles'

type CreateSessionHeroCardProps = {
  creating: boolean
  loggingOut: boolean
  onCreateSession: () => void
  onLogout: () => void
}

export default function CreateSessionHeroCard({
  creating,
  loggingOut,
  onCreateSession,
  onLogout,
}: CreateSessionHeroCardProps) {
  return (
    <View style={styles.heroCard}>
      <Text style={styles.kicker}>Valeria Score</Text>
      <Text style={styles.title}>Game Sessions</Text>
      <Text style={styles.subtitle}>
        Start a new table or jump back into one that is still in progress.
      </Text>

      <View style={styles.heroButtons}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.pressed,
            creating && styles.disabled,
          ]}
          onPress={onCreateSession}
          disabled={creating}
        >
          <Text style={styles.primaryButtonText}>
            {creating ? 'Creating...' : 'New Session'}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.pressed,
            loggingOut && styles.disabled,
          ]}
          onPress={onLogout}
          disabled={loggingOut}
        >
          <Text style={styles.secondaryButtonText}>
            {loggingOut ? 'Logging Out...' : 'Logout'}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}
