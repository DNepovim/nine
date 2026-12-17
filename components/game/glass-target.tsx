import { useEffect, type ComponentProps } from 'react'
import { View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

import { TargetCard } from '@/components/game/target-card'
import { GLASS_GLOSS, MIRROR_ORB } from '@/constants/colors'
import { PIE_SIZE } from '@/constants/game'

// A target as a pane of glass: the `glass` **target form**, MIRROR's.
//
// The disc is `PieCountdown`'s orb in the challenge's own light blue with a bright rim, and this
// form lays on what makes it glass: a few points of light on its curve that catch and let go, each
// on its own beat. Drawing only; the contract is the disc's.

// The points: where each sits as a part of the disc, how big it is as a part of the disc, and how
// far into its beat it starts. The biggest is on the upper left, where a light from there would
// strike a sphere; the rest scatter round it, so no two targets read as one pattern.
const SPARKS = [
  { x: 0.28, y: 0.24, r: 0.06, lag: 0 },
  { x: 0.7, y: 0.2, r: 0.03, lag: 700 },
  { x: 0.78, y: 0.66, r: 0.045, lag: 1300 },
  { x: 0.34, y: 0.78, r: 0.03, lag: 1900 },
] as const

// How long a point takes to catch the light and to let it go, and how long it rests dark between.
// The rest is spread by the target's seq, so the points of targets standing together do not blink in
// step.
const CATCH_MS = 380
const LET_GO_MS = 520
const REST_MS = 1500
const REST_SPREAD_MS = 1400
// How faint a point is at rest, so the disc is never bare.
const DIM = 0.22

function Spark({
  spark,
  size,
  seq,
}: {
  spark: (typeof SPARKS)[number]
  size: number
  seq: number
}) {
  const lit = useSharedValue(0)
  useEffect(() => {
    const rest = REST_MS + ((seq * 617 + spark.lag) % REST_SPREAD_MS)
    lit.value = withDelay(
      spark.lag,
      withRepeat(
        withSequence(
          withTiming(1, { duration: CATCH_MS, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: LET_GO_MS, easing: Easing.in(Easing.quad) }),
          withTiming(0, { duration: rest }),
        ),
        -1,
      ),
    )
  }, [lit, seq, spark.lag])
  const style = useAnimatedStyle(() => ({
    opacity: DIM + (1 - DIM) * lit.value,
    transform: [{ scale: 0.8 + 0.5 * lit.value }],
  }))
  const diameter = spark.r * 2 * size
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: spark.x * size - diameter / 2,
          top: spark.y * size - diameter / 2,
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: GLASS_GLOSS.spark,
        },
        style,
      ]}
    />
  )
}

export function GlassTarget(props: ComponentProps<typeof TargetCard>) {
  const { target, size = PIE_SIZE } = props
  return (
    <>
      <TargetCard orb={MIRROR_ORB} {...props} />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: target.position.x,
          top: target.position.y,
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
        }}
      >
        {SPARKS.map((spark, index) => (
          <Spark key={index} spark={spark} size={size} seq={target.seq} />
        ))}
      </View>
    </>
  )
}
