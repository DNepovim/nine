import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { CHIP_MS, STONE_MS } from '@/constants/siege'
import type { Tower } from '@/machines/siege'

// The flame on a tower that has been hit, and nothing more: it is drawn, it does not do
// anything. A wall that has taken a hit looks like one, in the one red a siege is allowed —
// the same `blood` the rest of the fight is drawn in, passed in rather than chosen here.
//
// It rides the tower's top. A tower's height is `left / hits`, settling after the stone
// lands, so the flame takes the same value on the same delay and the same duration: the
// fire sinks with the tower rather than hanging in the air above a stump, and goes out with
// the last of its height, so rubble carries none.

// The tower at full height, in the map points its box is drawn in — see BOX_H in
// siege-tower.tsx, less the room it leaves round the block.
const TOWER_HEIGHT = 36
const FLAME_W = 8
const FLAME_H = 11
const FLICKER_MS = 260

type FlameProps = { tower: Tower; x: number; y: number; blood: string }

export function SiegeFlame({ tower, x, y, blood }: FlameProps) {
  // Burning from the first hit, and kept until the tower has sunk: a felled tower's flame
  // goes out with the last of its height rather than blinking off at the hit.
  if (tower.left >= tower.hits) return null
  return <Flame tower={tower} x={x} y={y} blood={blood} />
}

function Flame({ tower, x, y, blood }: FlameProps) {
  const standing = tower.hits > 0 ? tower.left / tower.hits : 0
  const rise = useDerivedValue(() =>
    withDelay(STONE_MS, withTiming(standing, { duration: CHIP_MS })),
  )
  const flicker = useSharedValue(1)
  // Started once, on mount: set in render it would restart on every frame the tower is
  // redrawn, and a flame that never finishes a flicker is not flickering. The component only
  // exists once the tower has been hit, so an untouched wall runs no animation.
  useEffect(() => {
    flicker.value = withRepeat(
      withSequence(
        withTiming(0.78, { duration: FLICKER_MS, easing: Easing.inOut(Easing.quad) }),
        withTiming(1.08, { duration: FLICKER_MS, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    )
  }, [flicker])
  const lit = useAnimatedStyle(() => ({
    opacity: Math.min(1, rise.value * 5),
    transform: [{ translateY: -TOWER_HEIGHT * rise.value }, { scaleY: flicker.value }],
  }))

  return (
    <View
      pointerEvents="none"
      className="absolute"
      style={{ left: x, top: y, width: 0, height: 0 }}
    >
      <Animated.View
        style={[
          { position: 'absolute', left: -FLAME_W / 2, top: -FLAME_H, width: FLAME_W },
          lit,
        ]}
      >
        <Svg width={FLAME_W} height={FLAME_H} viewBox="0 0 8 11">
          <Path
            d="M4 0 C5.6 3 8 5 8 7.2 A4 3.8 0 0 1 0 7.2 C0 5 2.4 3 4 0 Z"
            fill={blood}
          />
        </Svg>
      </Animated.View>
    </View>
  )
}
