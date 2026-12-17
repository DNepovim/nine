import { useEffect, useMemo } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  makeMutable,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { STORM } from '@/constants/colors'
import { useRisingLevel } from '@/hooks/use-rising-level'
import { useTilt } from '@/hooks/use-tilt'
import { useViewport } from '@/hooks/use-viewport'
import { splashSpots, type Splash } from '@/lib/storm'

// The flood GLIMPSE's storm leaves behind the dial: a water surface that comes up from the
// bottom of the screen for as long as the run is played, and lies level whichever way the
// phone is turned.
//
// The level is the run's own clock, not the wall's: it climbs while the run is being played,
// holds where it stands under a pause and under game over, and starts again from the foot with
// the next run. It stops short of the dial's top rows, so it is weather and never a wall.
// Drawn behind the keys and the targets, which stay above it whatever it does.
//
// Two layers of wave slide in opposite directions over a body of water, and the whole
// surface turns about the middle of the screen as the phone does (`useTilt`).

// How high the water stands at the start and at the most, as shares of the screen, how long
// the run waits before it starts to come up, and how long it takes to bring it from one to
// the other. The water is there from the first frame, below the screen's foot: what the
// player sees is its surface coming up out of the bottom.
const START_LEVEL = 0
const TOP_LEVEL = 0.4
const RISE_DELAY_MS = 4000
const RISE_MS = 180_000

// How much quicker the water climbs for each life lost: the first loss adds this share of the
// base pace, the second the same again.
const PACE_PER_LIFE = 0.9

// The flood that takes the screen when the run is over: from wherever the water stands to past the
// top, slowly at first and ever faster, as water that has stopped being held back.
const FLOOD_TO = 1.1
const FLOOD_MS = 2600
const FLOOD_PAUSE_MS = 300
// How much taller the waves stand at the top of the climb than at the foot, as a multiple.
const SWELL = 2.6

// Splashes along the surface, each of three droplets thrown up and out and let fall.
const SPLASHES = splashSpots(17, 14)
const DROPLETS = [-1, 0.35, 1] as const
const DROPLET_SIZE = 3

const WAVELENGTH = 90
const STEP = 10

// A wave's outline across `span` points with `amp` of rise, and the body under it closed at
// `depth`. One wavelength longer than needed, so a slide of exactly one is seamless.
function wavePath(span: number, amp: number, depth: number, phase: number): string {
  const points: string[] = []
  for (let x = 0; x <= span + WAVELENGTH; x += STEP) {
    const y = amp + amp * Math.sin(((x + phase) / WAVELENGTH) * 2 * Math.PI)
    points.push(`${x === 0 ? 'M' : 'L'}${x} ${Math.round(y * 10) / 10}`)
  }
  return `${points.join(' ')} L${span + WAVELENGTH} ${depth} L0 ${depth} Z`
}

function Wave({
  span,
  depth,
  amp,
  phase,
  period,
  direction,
  fill,
}: {
  span: number
  depth: number
  amp: number
  phase: number
  period: number
  direction: 1 | -1
  fill: string
}) {
  const d = useMemo(() => wavePath(span, amp, depth, phase), [span, amp, depth, phase])
  const slide = useSharedValue(0)
  useEffect(() => {
    slide.value = withRepeat(
      withTiming(1, { duration: period, easing: Easing.linear }),
      -1,
    )
  }, [])
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: -direction * slide.value * WAVELENGTH - WAVELENGTH }],
  }))
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}>
      <Svg width={span + WAVELENGTH * 2} height={depth}>
        <Path d={d} fill={fill} />
      </Svg>
    </Animated.View>
  )
}

// One raindrop breaking on the surface. `t` runs nought to one over the splash and nought
// again for the wait before the first: a droplet is hidden at nought, so a splash that has
// not begun draws nothing.
function Droplet({
  t,
  side,
  spread,
  lift,
}: {
  t: SharedValue<number>
  side: number
  spread: number
  lift: number
}) {
  const style = useAnimatedStyle(() => ({
    opacity: t.value === 0 ? 0 : 1 - t.value,
    transform: [
      { translateX: side * spread * t.value },
      { translateY: -4 * lift * Math.abs(side * 0.5 + 0.5) * t.value * (1 - t.value) },
    ],
  }))
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: DROPLET_SIZE,
          height: DROPLET_SIZE,
          borderRadius: DROPLET_SIZE,
          backgroundColor: STORM.splash,
        },
        style,
      ]}
    />
  )
}

function SplashAt({ spot, width }: { spot: Splash; width: number }) {
  const t = useSharedValue(0)
  useEffect(() => {
    t.value = withDelay(
      spot.offset,
      withRepeat(
        withTiming(1, { duration: spot.period, easing: Easing.out(Easing.quad) }),
        -1,
      ),
    )
  }, [])
  return (
    <View style={{ position: 'absolute', left: (spot.at - 0.5) * width, top: -6 }}>
      {DROPLETS.map((side) => (
        <Droplet key={side} t={t} side={side} spread={spot.spread} lift={spot.lift} />
      ))}
    </View>
  )
}

// The one level the water stands at, read by the water behind the run and by the flood in front of
// it, so the flood begins where the water was. Made on first use rather than at import.
let sharedLevel: SharedValue<number> | null = null
const waterLevel = (): SharedValue<number> => (sharedLevel ??= makeMutable(START_LEVEL))

// A surface at `level`, a share of the screen: two layers of wave, the splashes breaking on it, all
// turned level whichever way the phone is held. The waves stand taller the higher the water.
function Surface({ level }: { level: SharedValue<number> }) {
  const { width, height } = useViewport()
  const tilt = useTilt()

  // Wide enough to cover the screen from any angle the surface can be turned to.
  const reach = Math.hypot(width, height)
  const span = reach * 2
  const anchor = useAnimatedStyle(() => ({
    transform: [
      { translateX: width / 2 },
      { translateY: height * (1 - level.value) },
      { rotate: `${tilt.value}rad` },
    ],
  }))
  // About the surface line: the body under it only gets taller, which nobody sees.
  const swell = useAnimatedStyle(() => ({
    transform: [
      {
        scaleY:
          1 +
          SWELL * Math.min(1, Math.max(0, (level.value - TOP_LEVEL) / (1 - TOP_LEVEL))),
      },
    ],
  }))

  // The splashes show once there is a surface on the screen to break on.
  const rain = useAnimatedStyle(() => ({ opacity: Math.min(1, level.value * 40) }))

  return (
    <View className="absolute inset-0 overflow-hidden" pointerEvents="none" aria-hidden>
      <Animated.View
        style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, anchor]}
      >
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, rain]}>
          {SPLASHES.map((spot) => (
            <SplashAt key={spot.at} spot={spot} width={width * 1.3} />
          ))}
        </Animated.View>
        <Animated.View
          style={[
            { position: 'absolute', left: -reach, top: -8, transformOrigin: 'top' },
            swell,
          ]}
        >
          <Wave
            span={span}
            depth={reach}
            amp={5}
            phase={0}
            period={4200}
            direction={1}
            fill={STORM.waterBack}
          />
          <Wave
            span={span}
            depth={reach}
            amp={4}
            phase={35}
            period={3000}
            direction={-1}
            fill={STORM.water}
          />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

// The flood behind the dial, for as long as the run is played. `lost` is how many hearts have gone:
// each quickens the climb. Once the run is over (`finished`) the flood in front takes the water
// over where it stands.
export function StormWater({
  running,
  runId,
  lost = 0,
  finished = false,
}: {
  running: boolean
  runId: string
  lost?: number
  finished?: boolean
}) {
  const level = useRisingLevel(
    running,
    runId,
    {
      from: START_LEVEL,
      to: TOP_LEVEL,
      delayMs: RISE_DELAY_MS,
      ms: RISE_MS / (1 + PACE_PER_LIFE * lost),
    },
    waterLevel(),
  )
  return finished ? null : <Surface level={level} />
}

// When the flood began, or 0 while there is none.
let floodAt = 0

// How much longer the flood needs, for the last-life cinematic to wait on.
export function floodLeft(): number {
  return floodAt === 0 ? 0 : Math.max(0, floodAt + FLOOD_MS + FLOOD_PAUSE_MS - Date.now())
}

// The end of a storm run, in front of everything: once the run is over (`finished`) the water
// comes up over the whole screen, dial and all, from where it stood — slowly, then faster and
// faster, with the waves growing as it climbs — before the game-over screen takes it.
export function StormFlood({ finished }: { finished: boolean }) {
  const level = waterLevel()
  useEffect(() => {
    floodAt = finished ? Date.now() : 0
    if (!finished) return
    // After the water behind the run has let go of the level in the same commit.
    const start = setTimeout(() => {
      cancelAnimation(level)
      level.value = withTiming(FLOOD_TO, {
        duration: FLOOD_MS,
        easing: Easing.in(Easing.cubic),
      })
    }, 0)
    return () => {
      clearTimeout(start)
    }
  }, [finished, level])
  return finished ? <Surface level={level} /> : null
}
