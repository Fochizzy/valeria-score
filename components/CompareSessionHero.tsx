import { Pressable, Text, View } from 'react-native'

import { compareSharedStyles as styles } from './compare-shared-styles'

type CompareSessionHeroProps = {
  joinCode: string
  livePulse: boolean
  canShare: boolean
  sharing: boolean
  canFinish: boolean
  finishing: boolean
  onShare: () => void
  onFinishGame: () => void
}

export default function CompareSessionHero({
  joinCode,
  livePulse,
  canShare,
  sharing,
  canFinish,
  finishing,
  onShare,
  onFinishGame,
}: CompareSessionHeroProps) {
  return (
    <View style={[styles.heroCard, livePulse && styles.heroCardLive]}>
      <View style={styles.heroTopRow}>
        <View style={styles.heroTextWrap}>
          <Text style={styles.heroKicker}>Live Session</Text>
          <Text style={styles.heroTitle}>Compare Scores</Text>
          <Text style={styles.heroSubtitle}>Scores update live as players save.</Text>
        </View>

        <View style={styles.joinCodeCard}>
          <Text style={styles.joinCodeLabel}>Code</Text>
          <Text style={styles.joinCodeValue}>{joinCode}</Text>
        </View>
      </View>

      <View style={styles.heroBottomRow}>
        <View style={styles.liveChip}>
          <Text style={styles.liveChipText}>{livePulse ? 'Live Update' : 'Realtime'}</Text>
        </View>

        <View style={styles.heroActions}>
          <Pressable
            style={({ pressed }) => [
              styles.secondaryHeroButton,
              pressed && styles.buttonPressed,
              !canShare && styles.ghostedButton,
            ]}
            onPress={onShare}
            disabled={!canShare}
          >
            <Text style={[styles.secondaryHeroButtonText, !canShare && styles.ghostedButtonText]}>
              {sharing ? 'Sharing...' : 'Share'}
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.finishButton,
              pressed && styles.buttonPressed,
              !canFinish && styles.ghostedButton,
            ]}
            onPress={onFinishGame}
            disabled={!canFinish}
          >
            <Text style={[styles.finishButtonText, !canFinish && styles.ghostedButtonText]}>
              {finishing ? 'Finishing...' : 'Finish Game'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  )
}
