import { useEffect } from 'react'
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

import { GROW_MS, WITHER_MS } from '@/constants/adventure'
import { splinePath, type Spline } from '@/lib/adventure-layout'
import { tiltedAt, type Sheet } from '@/lib/adventure-tilt'

const AnimatedPath = Animated.createAnimatedComponent(Path)

// One way, drawn: a cubic curve that draws itself on out of the crossroad and trims back
// into it when the hero goes somewhere else.
//
// Both the drawing on and the trimming are one dash pattern as long as the way itself, slid
// along it: at an offset of a whole length the dash has moved off the curve and nothing
// shows, and at nought it covers all of it. Negative, so the end that appears first is the
// crossroad's — a way grows outward, and withers back the same way.
//
// `d` comes from `animatedProps` rather than from a prop because the camera is a shared
// value: the curve is projected on the UI thread so a way keeps up with a sheet that is
// turning and drifting while React is busy, which it is on every press. The way itself holds
// still — it is a road on a map, and nothing but the camera moves it.
//
// The tilt is why the box is carried by a transform rather than simply laid out at its
// crossroad: the sheet lies away from the reader, so a crossroad up the map is drawn some way
// down from where it sits, and the curve inside the box is measured off that drawn place. The
// dash the way is revealed by is still measured on the flat length, which is a little more
// than the drawn one — so a way running up the sheet has finished drawing itself a moment
// before its own animation ends, which is nothing a player can see.

// How much of the way is showing, as an offset into that dash.
const dashOffset = (open: number, length: number): number => {
  'worklet'
  return -(1 - open) * length
}

const AHEAD_WIDTH = 2.4
const LIT_WIDTH = 3.6

// The soft edge a lit way carries, standing in for the tapering stroke the design asked for
// — SVG gives a path one width, so what says "this one is lit" is a wider, fainter copy of
// it underneath rather than a thicker end.
const GLOW_WIDTH = 10
const GLOW_ALPHA = '26'

export type StemState = 'growing' | 'steady' | 'withering'

export function WayStem({
  x,
  y,
  box,
  spline,
  sheet,
  lit,
  state,
  delay,
  creepMs,
  creepFrom,
  fade,
  gradientId,
  aheadInk,
  amber,
  ember,
}: {
  // Where the crossroad this way leaves sits on the canvas.
  x: number
  y: number
  // The square the curve is drawn in, with that crossroad at its centre.
  box: number
  spline: Spline
  // The camera, which is what says where the crossroad and the way's own end are drawn.
  sheet: SharedValue<Sheet>
  // Walked, or still only offered.
  lit: boolean
  state: StemState
  // The way's place in its fan, as a wait — so a crossroad blooms rather than appears.
  delay: number
  // The clock, on the one way that carries it — the way behind the hero. Three states:
  // a number is how long the red has to creep from the far end up to the hero, `held`
  // leaves it where it got to, and null clears it. Held rather than cleared while the
  // retreat runs, because a way that turned red is the way doing the dragging; snapping
  // it back to amber mid-pull would take the reason away.
  creepMs: number | 'held' | null
  // Where that creep starts: nought on a fresh crossroad, and however far the red had got
  // when the run was paused on a resumed one.
  creepFrom: number
  fade: number
  gradientId: string
  aheadInk: string
  amber: string
  ember: string
}) {
  const open = useSharedValue(state === 'growing' ? 0 : 1)
  const creep = useSharedValue(0)
  const half = box / 2

  useEffect(() => {
    if (state === 'growing') {
      // Back to nothing first, which matters for a way that has been here before: the way
      // the hero just failed at is still a way, and when the retreat lands it is offered
      // again — so it has to draw itself on with the rest of the fan rather than simply
      // still being there.
      open.value = 0
      open.value = withDelay(
        delay,
        withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) }),
      )
      return
    }
    if (state === 'withering') {
      open.value = withTiming(0, { duration: WITHER_MS, easing: Easing.in(Easing.quad) })
      return
    }
    open.value = withTiming(1, { duration: GROW_MS, easing: Easing.out(Easing.cubic) })
  }, [state, delay])

  // The clock, cooling the way behind the hero from its far end inward. Linear, because it
  // is the one thing on this screen that is not expression — a clock that eased would be
  // lying about how much time is left.
  useEffect(() => {
    if (creepMs === 'held') return
    creep.value = creepFrom
    if (creepMs === null) return
    creep.value = withTiming(1, { duration: creepMs, easing: Easing.linear })
  }, [creepMs, creepFrom])

  const dash = [spline.length, spline.length]

  // Where the tilt has put the crossroad this way leaves. The box goes there, and the curve
  // is drawn off it.
  const carried = useAnimatedStyle(() => {
    const lie = tiltedAt(sheet.value, x, y)
    return { transform: [{ translateX: lie.x - x }, { translateY: lie.y - y }] }
  })

  // The curve itself, once a frame. Shared by the way's three layers rather than worked out
  // per layer: they are the one line drawn three times, and projecting four points apiece is
  // four times the sum the flat path was.
  const path = useDerivedValue(() => splinePath(spline, half, half, sheet.value, x, y))

  const baseProps = useAnimatedProps(() => ({
    d: path.value,
    strokeDashoffset: dashOffset(open.value, spline.length),
  }))

  const creepProps = useAnimatedProps(() => ({
    d: path.value,
    strokeDashoffset: dashOffset(creep.value, spline.length),
  }))

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', left: x - half, top: y - half, width: box, height: box },
        carried,
      ]}
    >
      <Svg width={box} height={box} pointerEvents="none">
        {lit && (
          <Defs>
            {/* Along the way rather than across its box, so the cool end is the far one
              however the way is turned: amber where the hero stands, red behind it. */}
            <LinearGradient
              id={gradientId}
              x1={half}
              y1={half}
              x2={half + spline.toX}
              y2={half + spline.toY}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={ember} />
              <Stop offset="1" stopColor={amber} />
            </LinearGradient>
          </Defs>
        )}
        {lit && (
          <AnimatedPath
            animatedProps={baseProps}
            stroke={`${amber}${GLOW_ALPHA}`}
            strokeWidth={GLOW_WIDTH}
            strokeLinecap="round"
            strokeDasharray={dash}
            opacity={fade}
            fill="none"
          />
        )}
        <AnimatedPath
          animatedProps={baseProps}
          stroke={lit ? `url(#${gradientId})` : aheadInk}
          strokeWidth={lit ? LIT_WIDTH : AHEAD_WIDTH}
          strokeLinecap="round"
          strokeDasharray={dash}
          opacity={fade}
          fill="none"
        />
        {lit && (
          <AnimatedPath
            animatedProps={creepProps}
            stroke={ember}
            strokeWidth={LIT_WIDTH}
            strokeLinecap="round"
            strokeDasharray={dash}
            opacity={fade}
            fill="none"
          />
        )}
      </Svg>
    </Animated.View>
  )
}
