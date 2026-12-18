import { useEffect } from 'react'
import { Text } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import { TownMark } from '@/components/game/town-mark'
import { VillageClock } from '@/components/game/village-clock'
import { WALK_MS, WITHER_MS } from '@/constants/adventure'
import { mapLabel } from '@/constants/theme'
import { tiltedAt, type Sheet } from '@/lib/adventure-tilt'
import { NAME_BELOW, TOWN_BOX } from '@/lib/town-marks'

// The target at a way's end.
//
// A disc on the card colour with the numeral in the countdown's own ink, rather than in the
// amber the way is drawn in: amber on the parchment surface is about 2:1, so adventure's colour
// may be the line and the edge but never the number. It is the same pairing every target in
// the game is read off, which is the point — the dial answers this the way it answers any
// other target.
//
// And a clock on it. Every village at a crossroad holds out for its own length of time, so
// the ring inside its wall is this one's — see VillageClock. The red creeping up the way
// behind is still the crossroad's own deadline, which is the last of these to run out.
//
// The town takes the sheet's tilt and the name does not, which is the same line the turn is
// drawn along: a town is drawn on the map and so is as far off as the ground it stands on,
// while a name is read off the sheet and is set at one size wherever it is. A fan is never
// more than a pitch out, so its furthest town loses under a fifth and the number inside it
// is answered as easily as the nearest — what the tilt is for here is the way, which has to
// meet the town at its tip however short it is drawn.

export type BudState = 'growing' | 'withering' | 'absorbing'

export function WayBud({
  x,
  y,
  value,
  name,
  seed,
  named,
  endsAt,
  clockMs,
  now,
  fortified,
  state,
  delay,
  sheet,
  edge,
  ink,
  line,
  hatch,
  face,
}: {
  x: number
  y: number
  value: number
  // What the place at the end of this way is called — see lib/place-names.ts.
  name: string
  // The crossroad's seed, which is the hand its village is drawn by — see TownMark.
  seed: number
  // Whether there is room for the name. Two towns on the same fan can stand close enough
  // that their names would cross, and a crossed name is worse than no name — the place is
  // named again under the flame the moment the hero arrives there.
  named: boolean
  // The wall-clock moment this village gives up, and how long it had. Null while nothing is
  // counting — before the fan has finished drawing itself, and on a bud that is leaving.
  endsAt: number | null
  clockMs: number
  // The sheet's frame clock, which the ring is worked out against on the UI thread.
  now: SharedValue<number>
  // Whether the village at this way's end has walls worth the name. A walled village is a
  // fight, and the fan has to say so before it is chosen — which is what makes a crossroad
  // a decision rather than four numbers.
  fortified: boolean
  state: BudState
  delay: number
  // The camera. The village turns with the sheet — it is drawn on the map — but the number
  // and the name are read rather than drawn, so they are turned back; and the tilt is how
  // far off the ground it stands on is.
  sheet: SharedValue<Sheet>
  edge: string
  ink: string
  line: string
  hatch: string
  // The town's own face, which is also what it knocks the country out with.
  face: string
}) {
  const scale = useSharedValue(state === 'growing' ? 0 : 1)
  const opacity = useSharedValue(state === 'growing' ? 0 : 1)

  useEffect(() => {
    if (state === 'growing') {
      scale.value = withDelay(delay, withSpring(1, { damping: 13, stiffness: 190 }))
      opacity.value = withDelay(delay, withTiming(1, { duration: 200 }))
      return
    }
    // Refused: gone with the way it was hung on.
    if (state === 'withering') {
      scale.value = withTiming(0, { duration: WITHER_MS, easing: Easing.in(Easing.quad) })
      opacity.value = withTiming(0, { duration: WITHER_MS })
      return
    }
    // Chosen: it shrinks away over exactly the walk, so it is gone at the moment the hero
    // lands on it. A bud the hero reaches was never a thing to collect — it is the next
    // crossroad, and this is it becoming one.
    scale.value = withTiming(0, { duration: WALK_MS, easing: Easing.in(Easing.quad) })
    opacity.value = withDelay(WALK_MS * 0.55, withTiming(0, { duration: WALK_MS * 0.45 }))
  }, [state, delay])

  // The anchor: where on the sheet this settlement stands, which is the tilt's answer
  // rather than the way's own end — a way running up the map is drawn short, and this is the
  // point its tip was drawn to.
  const style = useAnimatedStyle(() => {
    const lie = tiltedAt(sheet.value, x, y)
    return {
      opacity: opacity.value,
      transform: [
        { translateX: lie.x - x },
        { translateY: lie.y - y },
        { scale: scale.value },
      ],
    }
  })

  // Rotated about its own centre, which for a zero-size anchor is the point it stands on —
  // so a disc turned back stays exactly where it was. The town's depth goes on here too,
  // about that same point, which is the ground it is standing on.
  const town = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${-sheet.value.turn}rad` },
      { scale: tiltedAt(sheet.value, x, y).scale },
    ],
  }))

  // How far under the middle the name hangs: clear of the lowest thing this kind of
  // settlement reaches down to, which a village and a wall do not agree about.
  const nameAt = NAME_BELOW[fortified ? 'walled' : 'open']

  // The name only turns. Hung off the settlement's own edge though, so it stays tucked under
  // a village that has been drawn smaller rather than floating clear of it.
  const label = useAnimatedStyle(() => {
    const lie = tiltedAt(sheet.value, x, y)
    return {
      transform: [
        { translateY: -(1 - lie.scale) * nameAt },
        { rotate: `${-sheet.value.turn}rad` },
      ],
    }
  })

  return (
    // A zero-size anchor at the end of the way, with the three parts of a settlement hung
    // off it: the village it is, the number it is worth and the name it goes by. One
    // animated wrapper, so the three arrive and leave as one thing.
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: x, top: y }, style]}
    >
      {/* The town, and the number inside its walls. Upright as one thing: a wall with its
          gate at the top would be a wall nobody drew, and the number is read rather than
          drawn whichever way the sheet is lying. */}
      <Animated.View
        className="absolute items-center justify-center"
        style={[
          { left: -TOWN_BOX / 2, top: -TOWN_BOX / 2, width: TOWN_BOX, height: TOWN_BOX },
          town,
        ]}
      >
        <TownMark
          seed={seed}
          fortified={fortified}
          face={face}
          line={line}
          hatch={hatch}
        />
        {/* The game's own ring, over the map's own town. */}
        <VillageClock now={now} endsAt={endsAt} clockMs={clockMs} edge={edge} />
        {/* The number is the thing being read on this whole sheet, so it gets the room:
            large enough to be answered at a glance from the far side of a fan. */}
        <Text
          selectable={false}
          className="absolute font-mono text-[17px] font-black"
          style={{ color: ink }}
        >
          {value}
        </Text>
      </Animated.View>
      {named && (
        <Animated.View
          className="absolute"
          style={[{ left: -54, top: nameAt, width: 108 }, label]}
        >
          <Text
            selectable={false}
            numberOfLines={1}
            // The map's own lettering — a serif, upper case and tracked, which is how a
            // sheet like this has always named a place. In the `dim` token rather than the
            // map ink, because it is text and so the one piece of this held to a text
            // contrast.
            className="text-center text-[9px] font-semibold tracking-[1.2px] text-dim"
            style={{ fontFamily: mapLabel }}
          >
            {name.toUpperCase()}
          </Text>
        </Animated.View>
      )}
    </Animated.View>
  )
}
