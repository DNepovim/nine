import { useMemo } from 'react'
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { SKY } from '@/constants/colors'
import { boltOf } from '@/lib/cloud-shape'

const AnimatedPath = Animated.createAnimatedComponent(Path)

// A strand of the bolt in three strokes laid one on another — a wide faint glow, the bolt's own
// colour, and a thin white-hot core — each drawn down by the same `struck`, 0 to 1.
const STROKES = [
  { color: SKY.boltGlow, width: 7 },
  { color: SKY.bolt, width: 3 },
  { color: '#FFFFFF', width: 1.2 },
] as const

function Strand({
  path,
  length,
  struck,
}: {
  path: string
  length: number
  struck: SharedValue<number>
}) {
  const props = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - struck.value),
  }))
  return (
    <>
      {STROKES.map((stroke) => (
        <AnimatedPath
          key={stroke.width}
          d={path}
          animatedProps={props}
          strokeDasharray={`${length}`}
          fill="none"
          stroke={stroke.color}
          strokeWidth={stroke.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </>
  )
}

// The lightning of a target let run out: a forked strike, jagged at every scale, drawn from the
// cloud downwards. The shape is the target's own, from its seed.
export function CloudBolt({
  seed,
  width,
  height,
  struck,
}: {
  seed: number
  width: number
  height: number
  struck: SharedValue<number>
}) {
  const bolt = useMemo(() => boltOf(seed, width, height), [seed, width, height])
  return (
    <Svg width={width} height={height} style={{ overflow: 'visible' }}>
      {bolt.strands.map((strand, index) => (
        <Strand key={index} {...strand} struck={struck} />
      ))}
    </Svg>
  )
}
