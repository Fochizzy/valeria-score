import { useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { theme } from '../../constants/theme'
import type { LoadedPhoto } from '../../lib/scan/queue'
import type { Box } from '../../lib/scan/types'

const HEIGHT = 132
/** How much around the card is shown, in parts of the card's own size. */
const MARGIN = 0.35

/** Centers a point of the photo, without showing past the photo's edge. */
function place(frame: number, image: number, center: number) {
  if (image <= frame) return (frame - image) / 2
  return Math.min(0, Math.max(frame - image, frame / 2 - center * image))
}

/** The part of the photo a question is about. A tap shows the whole photo. */
export default function PhotoCrop({ photo, box }: { photo: LoadedPhoto; box: Box | null }) {
  const [width, setWidth] = useState(0)
  const [isWhole, setIsWhole] = useState(false)
  if (!photo.uri) return null

  const target =
    box && box.w > 0 && box.h > 0 && !isWhole ? box : { x: 0, y: 0, w: 1, h: 1 }
  const margin = target === box ? MARGIN : 0
  const scale = Math.min(
    width / (target.w * (1 + margin * 2) * photo.width),
    HEIGHT / (target.h * (1 + margin * 2) * photo.height)
  )
  const imageWidth = photo.width * scale
  const imageHeight = photo.height * scale
  const left = place(width, imageWidth, target.x + target.w / 2)
  const top = place(HEIGHT, imageHeight, target.y + target.h / 2)

  return (
    <Pressable
      style={styles.frame}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      onPress={() => setIsWhole((current) => !current)}
      disabled={!box}
      accessibilityRole="imagebutton"
      accessibilityLabel={isWhole ? 'Whole photo. Show the card' : 'Card in your photo. Show the whole photo'}
    >
      {width > 0 ? (
        <Image
          source={{ uri: photo.uri }}
          style={{ position: 'absolute', left, top, width: imageWidth, height: imageHeight }}
        />
      ) : null}
      {width > 0 && box ? (
        <View
          pointerEvents="none"
          style={[
            styles.mark,
            {
              left: left + box.x * imageWidth,
              top: top + box.y * imageHeight,
              width: box.w * imageWidth,
              height: box.h * imageHeight,
            },
          ]}
        />
      ) : null}
      {box ? <Text style={styles.hint}>{isWhole ? 'Show card' : 'Whole photo'}</Text> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  frame: {
    height: HEIGHT,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  mark: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: theme.colors.gold,
    borderRadius: 4,
  },
  hint: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.sm,
    overflow: 'hidden',
    backgroundColor: 'rgba(10, 15, 30, 0.85)',
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
})
