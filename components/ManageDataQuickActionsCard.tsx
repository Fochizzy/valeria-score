import { Pressable, Text, View } from 'react-native'

import { manageDataSharedStyles as styles } from './manage-data-shared-styles'

type ManageDataQuickActionsCardProps = {
  disabled: boolean
  onRemoveMyHistory: () => void
  onDeleteAllSupabaseData: () => void
}

export default function ManageDataQuickActionsCard({
  disabled,
  onRemoveMyHistory,
  onDeleteAllSupabaseData,
}: ManageDataQuickActionsCardProps) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Quick Actions</Text>

      <Pressable
        style={({ pressed }) => [
          styles.actionButton,
          pressed && styles.buttonPressed,
          disabled && styles.buttonDisabled,
        ]}
        onPress={onRemoveMyHistory}
        disabled={disabled}
      >
        <Text style={styles.actionButtonText}>Remove Me From Game History</Text>
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.dangerButton,
          pressed && styles.buttonPressed,
          disabled && styles.buttonDisabled,
        ]}
        onPress={onDeleteAllSupabaseData}
        disabled={disabled}
      >
        <Text style={styles.dangerButtonText}>Delete My Supabase Account & Data</Text>
      </Pressable>

      <Text style={styles.helperText}>
        This is permanent. It deletes public table data and your Supabase auth user.
      </Text>
    </View>
  )
}
