import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated'

import type { Puff } from '@/lib/cloud-shape'

// How far the puffs part and swell as a hit thins a cloud.
const PARTING = 0.18
// How far the shade of a cloud's underside sits below its body, as a part of the cloud's side.
const SHADE_DROP = 0.03

function PuffView({
  from,
  to,
  side,
  color,
  drop,
  turned,
  parted,
}: {
  from: Puff
  to: Puff
  side: number
  color: string
  drop: number
  // How far the cloud has grown from one shape to the other, nought to one.
  turned: SharedValue<number>
  parted: SharedValue<number>
}) {
  // One puff on its way from its place in the cumulus to its place in the tower, its size and its
  // flatness with it; and, for a hit, outwards from the cloud's middle, so a thinning cloud comes
  // apart rather than only fading.
  const style = useAnimatedStyle(() => {
    const t = turned.value
    const x = from.x + (to.x - from.x) * t
    const y = from.y + (to.y - from.y) * t
    const width = (from.r + (to.r - from.r) * t) * 2 * side
    const squash = (from.squash ?? 1) + ((to.squash ?? 1) - (from.squash ?? 1)) * t
    const height = width * squash
    return {
      left: x * side - width / 2,
      top: (y + drop) * side - height / 2,
      width,
      height,
      borderRadius: height / 2,
      transform: [
        { translateX: (x - 0.5) * PARTING * side * 4 * parted.value },
        { translateY: (y - 0.55) * PARTING * side * 4 * parted.value },
        { scale: 1 + 0.5 * parted.value },
      ],
    }
  })
  return (
    <Animated.View style={[{ position: 'absolute', backgroundColor: color }, style]} />
  )
}

// A cloud's puffs, all in one colour, `drop` lower than they stand as a part of the side — which
// is how a layer of shade is laid under a layer of body.
function Puffs({
  from,
  to,
  side,
  color,
  drop = 0,
  turned,
  parted,
}: {
  from: readonly Puff[]
  to: readonly Puff[]
  side: number
  color: string
  drop?: number
  turned: SharedValue<number>
  parted: SharedValue<number>
}) {
  return (
    <>
      {from.map((puff, index) => {
        const end = to[index]
        return end === undefined ? null : (
          <PuffView
            key={index}
            from={puff}
            to={end}
            side={side}
            color={color}
            drop={drop}
            turned={turned}
            parted={parted}
          />
        )
      })}
    </>
  )
}

// A cloud as it is drawn: a layer of shade under a layer of body, each in its own colour.
// `shade` is left out where there is nothing to be in shade, as a flash of white.
export function CloudBody({
  from,
  to,
  side,
  body,
  shade,
  turned,
  parted,
}: {
  from: readonly Puff[]
  to: readonly Puff[]
  side: number
  body: string
  shade?: string
  turned: SharedValue<number>
  parted: SharedValue<number>
}) {
  return (
    <>
      {shade !== undefined && (
        <Puffs
          from={from}
          to={to}
          side={side}
          color={shade}
          drop={SHADE_DROP}
          turned={turned}
          parted={parted}
        />
      )}
      <Puffs
        from={from}
        to={to}
        side={side}
        color={body}
        turned={turned}
        parted={parted}
      />
    </>
  )
}
