import { Image, Text, View } from 'react-native'

import { cardImages } from '../data/cardImages'
import type { CompareEntry } from '../lib/compare-screen-data'
import { compareSharedStyles as styles } from './compare-shared-styles'

type CompareStandingsSectionProps = {
  scores: CompareEntry[]
  loading: boolean
}

export default function CompareStandingsSection({
  scores,
  loading,
}: CompareStandingsSectionProps) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Standings</Text>
        <View style={styles.sectionBadge}>
          <Text style={styles.sectionBadgeText}>{scores.length}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>Loading scores...</Text>
          <Text style={styles.emptyText}>Pulling the latest results for this session.</Text>
        </View>
      ) : scores.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No scores yet</Text>
          <Text style={styles.emptyText}>
            Add your own score or a guest player to begin the standings.
          </Text>
        </View>
      ) : (
        scores.map((entry, index) => (
          <View
            key={entry.id}
            style={[styles.scoreRow, (entry.isWinner || index === 0) && styles.scoreRowWinner]}
          >
            <View style={styles.rankWrap}>
              {entry.isWinner || index === 0 ? <Text style={styles.tinyCrown}>WIN</Text> : null}

              <View
                style={[
                  styles.rankBubble,
                  (entry.isWinner || index === 0) && styles.rankBubbleWinner,
                ]}
              >
                <Text style={styles.rankBubbleText}>{entry.placement ?? index + 1}</Text>
              </View>
            </View>

            <View style={styles.thumbWrap}>
              {entry.dukeSlug && cardImages[entry.dukeSlug] ? (
                <Image source={cardImages[entry.dukeSlug]} style={styles.thumb} resizeMode="cover" />
              ) : (
                <View style={styles.thumbFallback}>
                  <Text style={styles.thumbFallbackText}>No Duke</Text>
                </View>
              )}
            </View>

            <View style={styles.scoreMeta}>
              <Text style={styles.scoreName}>
                {entry.label}
                {entry.isGuest ? ' (Guest)' : ''}
              </Text>

              <Text style={styles.scoreDuke}>{entry.dukeName}</Text>

              <View style={styles.scoreStatusRow}>
                <View
                  style={[
                    styles.statusDot,
                    entry.locked ? styles.statusDotLocked : styles.statusDotOpen,
                  ]}
                />
                <Text style={styles.scoreSubtext}>
                  {entry.playerId ? `ID: ${entry.playerId}` : 'ID: -'} |{' '}
                  {entry.locked ? 'Locked' : 'Open'}
                </Text>
              </View>
            </View>

            <Text style={styles.scoreValue}>{entry.totalScore}</Text>
          </View>
        ))
      )}
    </View>
  )
}
