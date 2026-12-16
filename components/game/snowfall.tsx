import { useEffect, useMemo } from 'react'
import { View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { useScheme } from '@/hooks/use-scheme'
import { useViewport } from '@/hooks/use-viewport'
import { contrastRatio } from '@/lib/contrast'

// Snow behind a screen's content: a slow, endless fall that never takes a tap. Every screen
// draws its own, in the colour its own ground asks for. Each flake is one Reanimated view with
// one shared value on the UI thread, so the count is the dial if a low-end device ever drops frames.
const FLAKE_COUNT = 36

// Slow enough to read as weather rather than as a game effect, and spread wide so the flakes
// never fall in step.
const MIN_FALL_MS = 9000
const EXTRA_FALL_MS = 7000

// The first of these that shows on a ground, white before pale blue, and a deeper blue where
// neither does — snow on the day screen is blue, and on BLACKOUT's or the casino's it is white.
const SNOW_INKS = [
  { ink: '#FFFFFF', needs: 2.5 },
  { ink: '#9DC3E6', needs: 1.6 },
] as const
const SNOW_ON_PALE = '#4F7FB0'

function snowOn(ground: string): string {
  if (!ground.startsWith('#')) return SNOW_ON_PALE
  const found = SNOW_INKS.find(({ ink, needs }) => contrastRatio(ink, ground) >= needs)
  return found?.ink ?? SNOW_ON_PALE
}

// One flake: it falls from above the screen to below it and starts over, swaying as it goes.
// `phase` is where in the fall it starts, so a fresh mount is already snowing everywhere
// rather than filling in from the top.
function Flake({
  color,
  x,
  size,
  phase,
  duration,
  sway,
  swayTurns,
  opacity,
  height,
}: {
  color: string
  x: number
  size: number
  phase: number
  duration: number
  sway: number
  swayTurns: number
  opacity: number
  height: number
}) {
  const progress = useSharedValue(0)

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration, easing: Easing.linear }),
      -1,
      false,
    )
  }, [duration, progress])

  const style = useAnimatedStyle(() => {
    const t = (phase + progress.value) % 1
    return {
      transform: [
        { translateY: t * (height + size * 2) - size },
        { translateX: Math.sin(t * Math.PI * 2 * swayTurns) * sway },
      ],
    }
  })

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          left: x,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity,
        },
        style,
      ]}
    />
  )
}

export function Snowfall({ ground }: { ground?: string }) {
  const scheme = useScheme()
  const { width, height } = useViewport()
  const reduced = useReducedMotion()
  const color = snowOn(ground ?? scheme.inks.ground)

  const flakes = useMemo(
    () =>
      Array.from({ length: FLAKE_COUNT }, (_, id) => {
        // Nearer flakes are bigger, brighter and quicker; the far ones are small and faint.
        const near = Math.random()
        return {
          id,
          x: Math.random() * width,
          size: 2 + near * 4,
          opacity: 0.25 + near * 0.5,
          duration: (MIN_FALL_MS + Math.random() * EXTRA_FALL_MS) * (1.3 - near * 0.5),
          phase: Math.random(),
          sway: 6 + Math.random() * 14,
          swayTurns: 1 + Math.floor(Math.random() * 3),
        }
      }),
    [width],
  )

  if (reduced || height === 0) return null

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
    >
      {flakes.map((flake) => (
        <Flake
          key={flake.id}
          color={color}
          x={flake.x}
          size={flake.size}
          phase={flake.phase}
          duration={flake.duration}
          sway={flake.sway}
          swayTurns={flake.swayTurns}
          opacity={flake.opacity}
          height={height}
        />
      ))}
    </View>
  )
}
