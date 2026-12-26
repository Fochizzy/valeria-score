import { useEffect, useRef, type PropsWithChildren } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'

type PulseViewProps = PropsWithChildren<{
  pulseKey: number | string
  style?: StyleProp<ViewStyle>
}>

/**
 * The browser animates this itself. Reanimated would add over 600 KB of
 * script to the score screen for this one effect.
 */
export default function PulseView({ pulseKey, style, children }: PulseViewProps) {
  const ref = useRef<View>(null)

  useEffect(() => {
    const element = ref.current as unknown as HTMLElement | null

    element?.animate?.(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }],
      { duration: 240, easing: 'ease-in-out' }
    )
  }, [pulseKey])

  return (
    <View ref={ref} style={style}>
      {children}
    </View>
  )
}
