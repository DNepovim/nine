import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

import { CloudBody } from '@/components/game/cloud-body'
import { CloudBolt } from '@/components/game/cloud-bolt'
import { CloudRain } from '@/components/game/cloud-rain'
import { CloudVapor } from '@/components/game/cloud-vapor'
import { GROUND } from '@/components/game/openings/takeoff-ground'
import { TargetCard } from '@/components/game/target-card'
import { SKY } from '@/constants/colors'
import { PIE_SIZE, TARGET_EXIT_MS } from '@/constants/game'
import { useViewport } from '@/hooks/use-viewport'
import { cloudPuffs, towerPuffs } from '@/lib/cloud-shape'

// A target as a cloud: the `clouds` **target form**, LIFTOFF's. No disc and no ring — the card is
// only its number (`bare`), written on a cloud that is the clock. It arrives a fair-weather
// **cumulus**, and as its ring runs down it grows into a **cumulonimbus**, a dark tower that
// spreads into an anvil, and in the last third of the ring it starts to rain. A hit lets it thin
// out into vapour; a target let run out turns it fully to storm, and a bolt falls from it to the
// ground. Drawing only; the contract is the disc's.
//
// Every exit has to fit in `TARGET_EXIT_MS`: the card reports itself gone then, and the target is
// taken off the board with everything drawn here.

// How much bigger than the card the cloud is drawn, and how much bigger it is as a storm.
const SPREAD = 1.9
const GROWTH = 0.3
// Where in the ring the cumulus gives way to the tower, and where the rain begins.
const TURN_FROM = 0.1
const TURN_TO = 0.85
const RAIN_FROM = 2 / 3
// How dark the tower is at the start of its life, and how much darker it gets by the end.
const DARK_FROM = 0.2
const DARK_BY = 0.65
// How long the cloud takes to come in, and to turn dark when lost.
const ARRIVE_MS = 260
const DARKEN_MS = 120
const DYING_MS = 500
const MELT_MS = 380
// A lost target: how long the strike takes down, the flicker after it, and how long the cloud
// holds before it goes.
const STRIKE_MS = 90
const FLICKER_MS = 40
const HOLD_MS = 250
const BOLT_WIDTH = 0.9
// How far the rain falls, as a part of the card.
const RAIN_REACH = 0.5

export function CloudTarget(props: ComponentProps<typeof TargetCard>) {
  const { target, duration, size = PIE_SIZE, dying = false, frozen = false } = props
  const leaving = target.exit !== null || dying
  const running = !leaving && !frozen
  const side = size * SPREAD
  const seed = target.seq * 977 + 13
  const cumulus = useMemo(() => cloudPuffs(seed), [seed])
  const tower = useMemo(() => towerPuffs(seed), [seed])
  const { height } = useViewport()

  // The bolt reaches the ground: as far as the foot of the screen, from where the cloud stands.
  const box = useRef<View>(null)
  const [reach, setReach] = useState(size * 3)
  const boltWidth = size * BOLT_WIDTH

  // How much of the ring has gone, in ms: run up the way the pie runs its clock down, held where
  // it stands while the run is paused or the card is leaving.
  const age = useSharedValue(duration * (1 - target.startProgress))
  useEffect(() => {
    if (!running) {
      cancelAnimation(age)
      return
    }
    age.value = withTiming(duration, {
      duration: Math.max(0, duration - age.value),
      easing: Easing.linear,
    })
  }, [running])

  const arrive = useSharedValue(0)
  const gone = useSharedValue(0)
  const parted = useSharedValue(0)
  const vapor = useSharedValue(0)
  // 0 while the ring runs, 1 once the target has been lost; the bolt's progress down; and the
  // white the cloud flashes as it strikes.
  const struck = useSharedValue(0)
  const bolt = useSharedValue(0)
  const flash = useSharedValue(0)
  const flicker = useSharedValue(1)
  useEffect(() => {
    arrive.value = withTiming(1, { duration: ARRIVE_MS, easing: Easing.out(Easing.quad) })
  }, [])
  useEffect(() => {
    if (dying) {
      gone.value = withTiming(1, { duration: DYING_MS, easing: Easing.in(Easing.quad) })
      return
    }
    if (target.exit === null) return
    if (target.exit === 'hit') {
      parted.value = withTiming(1, { duration: MELT_MS, easing: Easing.out(Easing.quad) })
      vapor.value = withTiming(1, { duration: TARGET_EXIT_MS, easing: Easing.linear })
      gone.value = withTiming(1, { duration: MELT_MS, easing: Easing.in(Easing.quad) })
      return
    }
    // Lost: a storm at once, the bolt strikes down to the ground with a flash of the cloud and
    // flickers, the cloud holds a beat, then goes.
    struck.value = withTiming(1, { duration: DARKEN_MS })
    bolt.value = withTiming(1, { duration: STRIKE_MS, easing: Easing.in(Easing.quad) })
    flash.value = withDelay(
      STRIKE_MS,
      withSequence(
        withTiming(0.9, { duration: 30 }),
        withTiming(0, { duration: 120, easing: Easing.out(Easing.quad) }),
      ),
    )
    flicker.value = withDelay(
      STRIKE_MS,
      withSequence(
        withTiming(0.25, { duration: FLICKER_MS }),
        withTiming(1, { duration: FLICKER_MS }),
        withTiming(0.5, { duration: FLICKER_MS }),
        withTiming(1, { duration: FLICKER_MS }),
      ),
    )
    gone.value = withDelay(
      HOLD_MS,
      withTiming(1, {
        duration: TARGET_EXIT_MS - HOLD_MS,
        easing: Easing.in(Easing.quad),
      }),
    )
  }, [target.exit, dying])

  // How far through its ring the cloud is, and from that how far it has grown into the tower.
  const progress = useDerivedValue(() => Math.min(1, age.value / duration))
  const turned = useDerivedValue(() => {
    const t = Math.min(
      1,
      Math.max(0, (progress.value - TURN_FROM) / (TURN_TO - TURN_FROM)),
    )
    return Math.max(struck.value, t * t * (3 - 2 * t))
  })
  const rain = useDerivedValue(() =>
    target.exit === null && !dying
      ? Math.min(1, Math.max(0, (progress.value - RAIN_FROM) * 8))
      : 0,
  )

  const cloudStyle = useAnimatedStyle(() => ({
    opacity: arrive.value * (1 - gone.value),
    transform: [{ scale: 0.85 + GROWTH * turned.value }],
  }))
  const stormStyle = useAnimatedStyle(() => ({
    opacity: Math.max(struck.value, DARK_FROM + DARK_BY * progress.value),
  }))
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }))
  const boltStyle = useAnimatedStyle(() => ({ opacity: flicker.value }))

  return (
    <>
      <Animated.View
        ref={box}
        pointerEvents="none"
        onLayout={() => {
          box.current?.measureInWindow((_x, y) => {
            const next = Math.max(size, height * (1 - GROUND) - (y + side * 0.7))
            setReach((was) => (Math.abs(was - next) < 1 ? was : next))
          })
        }}
        style={{
          position: 'absolute',
          left: target.position.x + size / 2 - side / 2,
          top: target.position.y + size / 2 - side / 2,
          width: side,
          height: side,
        }}
      >
        <Animated.View
          style={[{ position: 'absolute', width: side, height: side }, cloudStyle]}
        >
          <CloudBody
            from={cumulus}
            to={tower}
            side={side}
            body={SKY.cloud}
            shade={SKY.cloudShade}
            turned={turned}
            parted={parted}
          />
          <Animated.View
            style={[{ position: 'absolute', width: side, height: side }, stormStyle]}
          >
            <CloudBody
              from={cumulus}
              to={tower}
              side={side}
              body={SKY.storm}
              shade={SKY.stormShade}
              turned={turned}
              parted={parted}
            />
          </Animated.View>
          <Animated.View
            style={[{ position: 'absolute', width: side, height: side }, flashStyle]}
          >
            <CloudBody
              from={cumulus}
              to={tower}
              side={side}
              body="#FFFFFF"
              turned={turned}
              parted={parted}
            />
          </Animated.View>
        </Animated.View>
        <CloudRain side={side} length={size * RAIN_REACH} shown={rain} />
        <CloudVapor side={side} vapor={vapor} seed={seed} />
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: side * 0.5 - boltWidth / 2,
              top: side * 0.7,
              width: boltWidth,
              height: reach,
            },
            boltStyle,
          ]}
        >
          <CloudBolt seed={seed} width={boltWidth} height={reach} struck={bolt} />
        </Animated.View>
      </Animated.View>
      <TargetCard {...props} bare={{ ink: SKY.numeral }} />
    </>
  )
}
