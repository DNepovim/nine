import { useMemo } from 'react'
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'

import { SKY } from '@/constants/colors'
import { seeded } from '@/lib/rng'

// What a cloud hit by the player becomes: wisps of vapour that leave it, each rising, drifting and
// swelling as it thins out, started one after another so the cloud does not go all at once.

const WISPS = 12
// How much of the whole run a wisp's own life takes, and how far into it the last one starts.
const LIFE = 0.7
const STAGGER = 1 - LIFE

function Wisp({
  at,
  side,
  vapor,
  seed,
}: {
  at: { x: number; y: number }
  side: number
  vapor: SharedValue<number>
  seed: number
}) {
  const wisp = useMemo(() => {
    const rng = seeded(seed)
    return {
      start: rng() * STAGGER,
      rise: 0.12 + rng() * 0.26,
      drift: (rng() - 0.5) * 0.3,
      swell: 1.4 + rng() * 1.2,
      radius: 0.05 + rng() * 0.06,
    }
  }, [seed])
  const style = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (vapor.value - wisp.start) / LIFE))
    return {
      // Strongest early and gone by the end, and never more than part-solid: vapour, not puff.
      opacity: 0.62 * (1 - t) * Math.min(1, t * 8 + 0.2),
      transform: [
        { translateX: wisp.drift * side * t },
        { translateY: -wisp.rise * side * t },
        { scale: 0.6 + (wisp.swell - 0.6) * t },
      ],
    }
  })
  const diameter = wisp.radius * 2 * side
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: at.x * side - diameter / 2,
          top: at.y * side - diameter / 2,
          width: diameter,
          height: diameter,
          borderRadius: diameter / 2,
          backgroundColor: SKY.cloud,
        },
        style,
      ]}
    />
  )
}

export function CloudVapor({
  side,
  vapor,
  seed,
}: {
  side: number
  vapor: SharedValue<number>
  seed: number
}) {
  // Scattered over where the cloud stands, so what leaves it is the cloud.
  const places = useMemo(() => {
    const rng = seeded(seed + 7)
    return Array.from({ length: WISPS }, () => ({
      x: 0.2 + rng() * 0.6,
      y: 0.42 + rng() * 0.26,
    }))
  }, [seed])
  return (
    <>
      {places.map((at, index) => (
        <Wisp key={index} at={at} side={side} vapor={vapor} seed={seed * 31 + index} />
      ))}
    </>
  )
}
