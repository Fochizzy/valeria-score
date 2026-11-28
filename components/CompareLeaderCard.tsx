import { Image, Text, View } from 'react-native'

import { cardImages } from '../data/cardImages'
import type { CompareEntry } from '../lib/compare-screen-data'
import { compareSharedStyles as styles } from './compare-shared-styles'

type CompareLeaderCardProps = {
  leader: CompareEntry | null
}

export default function CompareLeaderCard({ leader }: CompareLeaderCardProps) {
  if (!leader) {
    return null
  }

  return (
    <View style={styles.leaderCard}>
      <Text style={styles.leaderKicker}>
        {leader.isWinner || leader.placement === 1 ? 'Winner' : 'Current Leader'}
      </Text>

      <View style={styles.leaderRow}>
        <View style={styles.leaderThumbWrap}>
          {leader.dukeSlug && cardImages[leader.dukeSlug] ? (
            <Image
              source={cardImages[leader.dukeSlug]}
              style={styles.leaderThumb}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.leaderThumbFallback}>
              <Text style={styles.leaderThumbFallbackText}>No Duke</Text>
            </View>
          )}
        </View>

        <View style={styles.leaderMetaWrap}>
          <Text style={styles.leaderName}>Winner {leader.label}</Text>
          <Text style={styles.leaderMeta}>
            {leader.playerId ? `ID: ${leader.playerId}` : 'ID: -'}
          </Text>
          <Text style={styles.leaderDuke}>{leader.dukeName}</Text>
        </View>

        <View style={styles.leaderScoreWrap}>
          <View
            style={[
              styles.statusDot,
              leader.locked ? styles.statusDotLocked : styles.statusDotOpen,
            ]}
          />
          <Text style={styles.leaderScore}>{leader.totalScore}</Text>
        </View>
      </View>
    </View>
  )
}
