import { useEffect, type PropsWithChildren } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

type PulseViewProps = PropsWithChildren<{
  /** A new value plays the pulse. */
  pulseKey: number | string
  style?: StyleProp<ViewStyle>
}>

export default function PulseView({ pulseKey, style, children }: PulseViewProps) {
  const scale = useSharedValue(1)

  useEffect(() => {
    scale.value = withSequence(
      withTiming(1.05, { duration: 120 }),
      withTiming(1, { duration: 120 })
    )
  }, [scale, pulseKey])

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }))

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
}
