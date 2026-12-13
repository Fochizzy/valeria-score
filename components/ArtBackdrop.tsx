import type { ReactNode } from 'react'
import {
  ImageBackground,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { theme } from '../constants/theme'

export const backdropArt = {
  citizen: require('../assets/Citizen Backdrop.png') as ImageSourcePropType,
  compare: require('../assets/compare.png') as ImageSourcePropType,
  account: require('../assets/Deletion Page.png') as ImageSourcePropType,
  stats: require('../assets/Player Stats.png') as ImageSourcePropType,
  realm: require('../assets/Profile.jpg') as ImageSourcePropType,
}

type Props = {
  children: ReactNode
  /** Backdrop art. Defaults to the citizen art. */
  source?: ImageSourcePropType
  /** Use the heavier scrim on data-dense screens. */
  dense?: boolean
  style?: StyleProp<ViewStyle>
}

// The one way to put card art behind a screen: same fit, same scrim, same
// fallback color everywhere, so backgrounds look consistent across the app.
export default function ArtBackdrop({
  children,
  source = backdropArt.citizen,
  dense = false,
  style,
}: Props) {
  return (
    <ImageBackground
      source={source}
      style={[styles.background, style]}
      resizeMode="cover"
    >
      <View style={[styles.scrim, dense && styles.scrimDense]}>{children}</View>
    </ImageBackground>
  )
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrim: {
    flex: 1,
    backgroundColor: theme.colors.backdropScrim,
  },
  scrimDense: {
    backgroundColor: theme.colors.backdropScrimDense,
  },
})
