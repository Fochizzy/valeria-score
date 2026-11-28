import { Pressable, Text, View } from 'react-native'

import {
  buildManagedGuestDeleteLabel,
  type ManageDataGuestProfileRow,
} from '../lib/manage-data-screen-state'
import { manageDataSharedStyles as styles } from './manage-data-shared-styles'

type ManageGuestProfilesSectionProps = {
  loading: boolean
  working: boolean
  guestProfiles: ManageDataGuestProfileRow[]
  guestCount: number
  onDeleteGuestProfile: (guestId: string, guestLabel: string) => void
}

export default function ManageGuestProfilesSection({
  loading,
  working,
  guestProfiles,
  guestCount,
  onDeleteGuestProfile,
}: ManageGuestProfilesSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Guest Profiles I Created</Text>
        <Text style={styles.sectionCount}>{guestCount}</Text>
      </View>

      {loading ? (
        <Text style={styles.emptyText}>Loading guest profiles...</Text>
      ) : guestProfiles.length === 0 ? (
        <Text style={styles.emptyText}>No guest profiles under your account.</Text>
      ) : (
        guestProfiles.map((guest) => {
          const guestLabel = buildManagedGuestDeleteLabel(guest)

          return (
            <View key={guest.id} style={styles.rowCard}>
              <View style={styles.rowMeta}>
                <Text style={styles.rowTitle}>{guest.display_name}</Text>
                <Text style={styles.rowSub}>{guest.public_player_id}</Text>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.smallDangerButton,
                  pressed && styles.buttonPressed,
                  working && styles.buttonDisabled,
                ]}
                onPress={() => onDeleteGuestProfile(guest.id, guestLabel)}
                disabled={working}
              >
                <Text style={styles.smallDangerButtonText}>Delete</Text>
              </Pressable>
            </View>
          )
        })
      )}
    </View>
  )
}
