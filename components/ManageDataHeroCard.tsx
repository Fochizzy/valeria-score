import { Text, View } from 'react-native'

import { manageDataSharedStyles as styles } from './manage-data-shared-styles'

export default function ManageDataHeroCard() {
  return (
    <View style={styles.heroCard}>
      <Text style={styles.kicker}>Privacy & Cleanup</Text>
      <Text style={styles.title}>Manage Data</Text>
      <Text style={styles.subtitle}>
        Delete guest profiles, remove yourself from history, delete games you
        created, or permanently delete your Supabase account and data.
      </Text>
    </View>
  )
}
