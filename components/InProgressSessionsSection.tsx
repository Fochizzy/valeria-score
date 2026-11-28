import { ActivityIndicator, Pressable, Text, View } from 'react-native'

import type { InProgressSession } from '../lib/create-session'
import {
  buildCreateSessionSectionMeta,
  buildCreateSessionTimestampLabel,
} from '../lib/create-session-screen-state'
import { theme } from '../constants/theme'
import { createSessionSharedStyles as styles } from './create-session-shared-styles'

type InProgressSessionsSectionProps = {
  deletingId: string
  loadingSessions: boolean
  sessions: InProgressSession[]
  onDeleteSession: (session: InProgressSession) => void
  onResumeSession: (session: InProgressSession) => void
}

export default function InProgressSessionsSection({
  deletingId,
  loadingSessions,
  sessions,
  onDeleteSession,
  onResumeSession,
}: InProgressSessionsSectionProps) {
  const sectionMeta = buildCreateSessionSectionMeta(sessions)

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>In Progress</Text>
        <Text style={styles.sectionMeta}>{sectionMeta.countLabel}</Text>
      </View>

      {loadingSessions ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={theme.colors.accent} />
          <Text style={styles.loadingText}>Loading your sessions...</Text>
        </View>
      ) : sessions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>{sectionMeta.emptyTitle}</Text>
          <Text style={styles.emptyText}>{sectionMeta.emptyText}</Text>
        </View>
      ) : (
        sessions.map((session) => (
          <View key={session.id} style={styles.sessionCard}>
            <View style={styles.sessionTop}>
              <View style={styles.sessionMeta}>
                <Text style={styles.sessionCode}>{session.join_code}</Text>
                <Text style={styles.sessionTime}>
                  {buildCreateSessionTimestampLabel(session.created_at)}
                </Text>
              </View>

              <View style={styles.sessionPill}>
                <Text style={styles.sessionPillText}>Open</Text>
              </View>
            </View>

            <View style={styles.sessionActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.resumeButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => onResumeSession(session)}
              >
                <Text style={styles.resumeButtonText}>Resume</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.deleteButton,
                  pressed && styles.pressed,
                  deletingId === session.id && styles.disabled,
                ]}
                onPress={() => onDeleteSession(session)}
                disabled={deletingId === session.id}
              >
                <Text style={styles.deleteButtonText}>
                  {deletingId === session.id ? 'Deleting...' : 'Delete'}
                </Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </View>
  )
}
