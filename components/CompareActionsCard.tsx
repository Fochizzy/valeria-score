import { Pressable, Text, View } from 'react-native'

import { compareSharedStyles as styles } from './compare-shared-styles'

type CompareActionsCardProps = {
  sharing: boolean
  finishing: boolean
  loggingOut: boolean
  canFinish: boolean
  onShare: () => void
  onAddGuest: () => void
  onFinishGame: () => void
  onPlayerStats: () => void
  onDukeStats: () => void
  onManageData: () => void
  onNewSession: () => void
  onLogout: () => void
}

export default function CompareActionsCard({
  sharing,
  finishing,
  loggingOut,
  canFinish,
  onShare,
  onAddGuest,
  onFinishGame,
  onPlayerStats,
  onDukeStats,
  onManageData,
  onNewSession,
  onLogout,
}: CompareActionsCardProps) {
  return (
    <View style={styles.actionsCard}>
      <Text style={styles.sectionTitle}>Session Actions</Text>

      <View style={styles.actionsGrid}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryGridButton,
            pressed && styles.buttonPressed,
            sharing && styles.buttonDisabled,
          ]}
          onPress={onShare}
          disabled={sharing}
        >
          <Text style={styles.primaryGridButtonText}>
            {sharing ? 'Sharing...' : 'Share Results'}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.gridButton, pressed && styles.buttonPressed]}
          onPress={onAddGuest}
        >
          <Text style={styles.gridButtonText}>Add Guest</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.finishGridButton,
            pressed && styles.buttonPressed,
            !canFinish && styles.buttonDisabled,
          ]}
          onPress={onFinishGame}
          disabled={!canFinish}
        >
          <Text style={styles.finishGridButtonText}>
            {finishing ? 'Finishing...' : 'Finish Game'}
          </Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.gridButton, pressed && styles.buttonPressed]}
          onPress={onPlayerStats}
        >
          <Text style={styles.gridButtonText}>Player Stats</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.gridButton, pressed && styles.buttonPressed]}
          onPress={onDukeStats}
        >
          <Text style={styles.gridButtonText}>Duke Stats</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.gridButton, pressed && styles.buttonPressed]}
          onPress={onManageData}
        >
          <Text style={styles.gridButtonText}>Manage Data</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.gridButton, pressed && styles.buttonPressed]}
          onPress={onNewSession}
        >
          <Text style={styles.gridButtonText}>New Session</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && styles.buttonPressed,
            loggingOut && styles.buttonDisabled,
          ]}
          onPress={onLogout}
          disabled={loggingOut}
        >
          <Text style={styles.logoutButtonText}>
            {loggingOut ? 'Logging Out...' : 'Logout'}
          </Text>
        </Pressable>
      </View>
    </View>
  )
}
