import * as Haptics from 'expo-haptics'
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, Polyline, RadialGradient, Stop } from 'react-native-svg'
import { scheduleOnRN } from 'react-native-worklets'

import { TargetCard } from '@/components/game/target-card'
import { STORM, STORM_ORB } from '@/constants/colors'
import { PIE_SIZE, TARGET_EXIT_MS } from '@/constants/game'
import { useViewport } from '@/hooks/use-viewport'
import { boltPath, boltPoints } from '@/lib/storm'
import { glimpseLeft } from '@/lib/target-clock'

// A target as a disc a bolt of lightning hits: the `struck` **target form**, GLIMPSE's.
//
// The disc is the ordinary one, and the number on it is the run's **glimpse** as it always
// is. What this form adds is the reason the number goes: when the glimpse is over, a bolt
// comes down from the top of the board onto the disc and the flash it makes swallows the
// number as the card fades it out. Drawing only — the glimpse is `PieCountdown`'s, counted
// by the same figure here, so the bolt and the blanking land together.
//
// Keeps the contract a disc keeps, so the machine and the screen never hear about it.

// How wide the screen's padding is either side of the board, which the board's middle is the
// screen's middle past; and how far above the board a bolt starts until it has been measured.
const SCREEN_PAD = 16
const SKY_FALLBACK = 120
// How wide a bolt's stroke is, and how much room the box it is drawn in leaves for it.
const BOLT_MARGIN = 12
// How far the glow around the foot of the bolt spreads, against the disc.
const GLOW_RATIO = 3.2
// A disc that is hit burns out: charred black with an ember rim, there at once and gone with the card.
const CHAR = '#1A1008'
const EMBER = '#FF8A3D'
const STRIKE_STEPS = [
  { to: 1, ms: 40 },
  { to: 0.25, ms: 70 },
  { to: 1, ms: 50 },
  { to: 0, ms: 280 },
] as const

export function StruckTarget(props: ComponentProps<typeof TargetCard>) {
  const { target, glimpse = null, size = PIE_SIZE, frozen = false, dying = false } = props
  const leaving = target.exit !== null || dying
  // Whatever of the glimpse is left to wait for, counted the way the card counts it.
  const wait = glimpseLeft(glimpse, target.startProgress, target.duration)
  const strike = useSharedValue(0)
  const burn = useSharedValue(0)
  const burnt = target.exit === 'hit'

  // A taken disc is scorched as it goes: blackened in a flicker, then faded out with the card.
  useEffect(() => {
    if (!burnt) return
    burn.value = withSequence(
      withTiming(0.95, { duration: 60 }),
      withTiming(0.6, { duration: 60 }),
      withTiming(0.9, { duration: 60 }),
      withTiming(0, { duration: TARGET_EXIT_MS }),
    )
  }, [burnt])
  const burnStyle = useAnimatedStyle(() => ({ opacity: burn.value }))
  const held = useSharedValue(wait ?? 0)
  const active = !leaving && !frozen

  // The bolt falls when the glimpse has run out, held where it stands while the run is
  // paused and cancelled for a card that leaves first, so no bolt hits one already gone.
  useEffect(() => {
    if (wait === null || wait === 0) return
    if (!active) {
      cancelAnimation(held)
      return
    }
    if (held.value <= 0) return
    const land = () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    }
    held.value = withTiming(
      0,
      { duration: held.value, easing: Easing.linear },
      (finished) => {
        if (!finished) return
        scheduleOnRN(land)
        strike.value = withSequence(
          ...STRIKE_STEPS.map(({ to, ms }) => withTiming(to, { duration: ms })),
        )
      },
    )
  }, [active])

  // Every bolt falls from the same place — the middle of the screen's top edge, behind the top bar —
  // down to the middle of its disc. The edge is found by measuring: how far this board's top is
  // from the window's.
  const { width } = useViewport()
  const box = useRef<View>(null)
  const [sky, setSky] = useState(SKY_FALLBACK)
  const bolt = useMemo(() => {
    const from = {
      x: (width - SCREEN_PAD * 2) / 2 - target.position.x,
      y: -target.position.y - sky,
    }
    const foot = { x: size / 2, y: size / 2 }
    const length = Math.hypot(foot.x - from.x, foot.y - from.y)
    const along = { x: (foot.x - from.x) / length, y: (foot.y - from.y) / length }
    // A bolt straight down in its own box, laid along the line from the sky to the disc.
    const spine = boltPoints(target.seq + 1, 0, length).map((point) => ({
      x: from.x + along.x * point.y - along.y * point.x,
      y: from.y + along.y * point.y + along.x * point.x,
    }))
    const xs = spine.map((point) => point.x)
    const ys = spine.map((point) => point.y)
    const left = Math.min(...xs) - BOLT_MARGIN
    const top = Math.min(...ys) - BOLT_MARGIN
    return {
      left,
      top,
      width: Math.max(...xs) - left + BOLT_MARGIN,
      height: Math.max(...ys) - top + BOLT_MARGIN,
      points: boltPath(spine.map((point) => ({ x: point.x - left, y: point.y - top }))),
    }
  }, [target.seq, target.position.x, target.position.y, size, width, sky])
  const points = bolt.points
  const boltStyle = useAnimatedStyle(() => ({ opacity: strike.value }))
  const glow = size * GLOW_RATIO
  const id = `strike-${target.id}`

  return (
    <>
      <TargetCard orb={STORM_ORB} {...props} />
      <View
        ref={box}
        pointerEvents="none"
        onLayout={() => {
          box.current?.measureInWindow((_x, y) => {
            setSky((was) =>
              Math.abs(was - (y - target.position.y)) < 1 ? was : y - target.position.y,
            )
          })
        }}
        style={{
          position: 'absolute',
          left: target.position.x,
          top: target.position.y,
          width: size,
          height: size,
        }}
      >
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: 0,
              top: 0,
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: CHAR,
              borderWidth: 3,
              borderColor: EMBER,
            },
            burnStyle,
          ]}
        />
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: (size - glow) / 2,
              top: (size - glow) / 2,
              width: glow,
              height: glow,
            },
            boltStyle,
          ]}
        >
          <Svg width={glow} height={glow}>
            <Defs>
              <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={STORM.glow} stopOpacity={0.95} />
                <Stop offset="55%" stopColor={STORM.glow} stopOpacity={0.35} />
                <Stop offset="100%" stopColor={STORM.glow} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={glow / 2} cy={glow / 2} r={glow / 2} fill={`url(#${id})`} />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: bolt.left,
              top: bolt.top,
            },
            boltStyle,
          ]}
        >
          <Svg width={bolt.width} height={bolt.height}>
            <Polyline
              points={points}
              fill="none"
              stroke={STORM.boltEdge}
              strokeWidth={8}
              strokeOpacity={0.6}
              strokeLinejoin="round"
            />
            <Polyline
              points={points}
              fill="none"
              stroke={STORM.bolt}
              strokeWidth={3}
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      </View>
    </>
  )
}
