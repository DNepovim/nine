import { useEffect } from 'react'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import { SKY } from '@/constants/colors'

// The rain a storm cloud lets fall once its ring is nearly out: streaks that start at its foot and
// fall, each on its own beat, getting no further than a short way below it.
const STREAKS = [0.3, 0.38, 0.45, 0.5, 0.55, 0.62, 0.7] as const

function Streak({
  at,
  index,
  side,
  length,
}: {
  at: number
  index: number
  side: number
  length: number
}) {
  const fall = useSharedValue(0)
  useEffect(() => {
    fall.value = withDelay(
      (index * 137) % 420,
      withRepeat(withTiming(1, { duration: 520, easing: Easing.in(Easing.quad) }), -1),
    )
  }, [fall, index])
  const style = useAnimatedStyle(() => ({
    opacity: fall.value === 0 ? 0 : 0.9 * (1 - fall.value * 0.7),
    transform: [{ translateY: fall.value * length }],
  }))
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: at * side,
          top: side * 0.72,
          width: 2,
          height: length * 0.3,
          borderRadius: 1,
          backgroundColor: SKY.rain,
        },
        style,
      ]}
    />
  )
}

export function CloudRain({
  side,
  length,
  shown,
}: {
  side: number
  length: number
  // How much of the rain is there, nought to one: none until the last third of the ring.
  shown: SharedValue<number>
}) {
  const style = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: 0, top: 0, width: side, height: side },
        style,
      ]}
    >
      {STREAKS.map((at, index) => (
        <Streak key={index} at={at} index={index} side={side} length={length} />
      ))}
    </Animated.View>
  )
}
