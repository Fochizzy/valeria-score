import { Pressable, Text, View } from 'react-native'

import {
  buildManagedSessionSubtitle,
  buildManagedSessionTitle,
  type ManageDataSessionRow,
} from '../lib/manage-data-screen-state'
import { manageDataSharedStyles as styles } from './manage-data-shared-styles'

type ManageOwnedSessionsSectionProps = {
  loading: boolean
  working: boolean
  ownedSessions: ManageDataSessionRow[]
  sessionCount: number
  onDeleteOwnedSession: (session: ManageDataSessionRow) => void
}

export default function ManageOwnedSessionsSection({
  loading,
  working,
  ownedSessions,
  sessionCount,
  onDeleteOwnedSession,
}: ManageOwnedSessionsSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Games I Created</Text>
        <Text style={styles.sectionCount}>{sessionCount}</Text>
      </View>

      {loading ? (
        <Text style={styles.emptyText}>Loading owned games...</Text>
      ) : ownedSessions.length === 0 ? (
        <Text style={styles.emptyText}>No owned game history found.</Text>
      ) : (
        ownedSessions.map((session) => (
          <View key={session.id} style={styles.rowCard}>
            <View style={styles.rowMeta}>
              <Text style={styles.rowTitle}>{buildManagedSessionTitle(session)}</Text>
              <Text style={styles.rowSub}>{buildManagedSessionSubtitle(session)}</Text>
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.smallDangerButton,
                pressed && styles.buttonPressed,
                working && styles.buttonDisabled,
              ]}
              onPress={() => onDeleteOwnedSession(session)}
              disabled={working}
            >
              <Text style={styles.smallDangerButtonText}>Delete Game</Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  )
}
