import { useFonts } from 'expo-font'
import { useEffect, type ComponentProps } from 'react'
import { View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import DSEG7Font from '@/assets/fonts/DSEG7Classic-Bold.ttf'
import { TargetCard } from '@/components/game/target-card'
import { MONITOR_ORB } from '@/constants/colors'
import { PIE_SIZE } from '@/constants/game'
import { heartbeatScale } from '@/lib/ecg'

// A target as a disc that beats like a heart: the `beating` **target form**, NO SLIP's.
//
// The disc is a dark orb in the trace's green with its number in the monitor's seven-segment
// digits, the face the vitals behind the run are read in. What this form adds is a heartbeat — two
// quick, smooth zooms and a rest — and the heart is the clock: as the disc's time runs down the
// beat slows and shrinks, a pulse dying away, until at the end it is barely a flutter. Held still
// while the run is paused and while the disc is leaving, so a hit's exit is the card's alone.
// Drawing only.

// How long one beat takes at the start of the disc's time and at the end, in ms, and how much of
// its swell is left by then.
const BEAT_FAST_MS = 650
const BEAT_SLOW_MS = 1800
const LEAST_SWELL = 0.2

export function HeartTarget(props: ComponentProps<typeof TargetCard>) {
  const { target, duration, size = PIE_SIZE, frozen = false, dying = false } = props
  const [loaded] = useFonts({ DSEG7: DSEG7Font })
  const active = target.exit === null && !dying && !frozen

  // How much of the ring has gone, in ms: run up the way the pie runs its clock down, held where
  // it stands while the disc is not live.
  const age = useSharedValue(duration * (1 - target.startProgress))
  const live = useSharedValue(active)
  const phase = useSharedValue(0)
  useEffect(() => {
    live.value = active
    if (!active) {
      cancelAnimation(age)
      return
    }
    age.value = withTiming(duration, {
      duration: Math.max(0, duration - age.value),
      easing: Easing.linear,
    })
  }, [active])

  // The beat is stepped by the frame rather than timed, so its pace can change under it without
  // the beat jumping.
  const progress = useDerivedValue(() => Math.min(1, age.value / duration))
  useFrameCallback((frame) => {
    if (!live.value) return
    const period = BEAT_FAST_MS + (BEAT_SLOW_MS - BEAT_FAST_MS) * progress.value
    phase.value = (phase.value + (frame.timeSincePreviousFrame ?? 0) / period) % 1
  })

  // A box exactly the disc's size, scaled about its own middle. The card places itself by its
  // own position, so it is drawn inside the box shifted back by that position.
  const { x, y } = target.position
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        scale:
          1 +
          (heartbeatScale(phase.value) - 1) * (1 - (1 - LEAST_SWELL) * progress.value),
      },
    ],
  }))
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        { position: 'absolute', left: x, top: y, width: size, height: size },
        style,
      ]}
    >
      <View pointerEvents="box-none" style={{ position: 'absolute', left: -x, top: -y }}>
        <TargetCard
          {...props}
          orb={loaded ? { ...MONITOR_ORB, face: 'DSEG7' } : MONITOR_ORB}
        />
      </View>
    </Animated.View>
  )
}
