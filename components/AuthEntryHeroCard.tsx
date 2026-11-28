import { Image, Text, View } from 'react-native'

import { authEntrySharedStyles as styles } from './auth-entry-shared-styles'

const logo = require('../assets/valeria_logo.jpeg')

type AuthEntryHeroCardProps = {
  kicker?: string
  subtitle: string
  title: string
}

export default function AuthEntryHeroCard({
  kicker = 'Valeria Score',
  subtitle,
  title,
}: AuthEntryHeroCardProps) {
  return (
    <View style={styles.heroCard}>
      <View style={styles.logoFrame}>
        <Image source={logo} style={styles.logo} resizeMode="contain" />
      </View>

      <Text style={styles.kicker}>{kicker}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  )
}
