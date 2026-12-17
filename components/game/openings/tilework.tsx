import { useEffect } from 'react'
import { View } from 'react-native'
import {
  Easing,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import type { OpeningSceneProps } from '@/components/game/opening-layer'
import { TileWall } from '@/components/game/tile-wall'
import type { OpeningTake } from '@/modes'

// FOUR BY FOUR's **opening**: a wall being tiled.
//
// The scene itself draws nothing: it runs `sweep` from nought to one, and the wall behind the run
// (`TileWall`, drawn under the screen while the scene plays) lays its tiles in a wave from the
// top-left corner as `sweep` reaches them. When the wave is through the wall is simply there, as
// the scene's **remains**, and stays behind the run — the keys and the targets are tiles of it.
//
// The `short` take is the same wave quickly, for a run dealt again.

const BEATS = {
  full: { wait: 250, lay: 1700, done: 2300 },
  short: { wait: 0, lay: 420, done: 520 },
} as const satisfies Record<OpeningTake, { wait: number; lay: number; done: number }>

// The wall as the scene's `Under`, laid as `sweep` goes.
export function TileworkUnder({ sweep }: { sweep: SharedValue<number> }) {
  return <TileWall sweep={sweep} />
}

// How long the tiles take to leave when the run is over, and how long the screen after it waits
// beyond that.
const OUT_MS = 1100
const OUT_PAUSE_MS = 200

// When the wall began to come down, or 0 while it stands.
let outAt = 0

// How much longer the wall needs, for the last-life cinematic to wait on.
export function tileworkOutLeft(): number {
  return outAt === 0 ? 0 : Math.max(0, outAt + OUT_MS + OUT_PAUSE_MS - Date.now())
}

// The wall as what the scene leaves behind, whole, for as long as the run lasts — and when the run
// is over (`finished`) taken away tile by tile, from the corner it was laid from.
export function TileworkRemains({ finished }: { finished: boolean }) {
  const out = useSharedValue(0)
  useEffect(() => {
    if (!finished) {
      outAt = 0
      out.value = 0
      return
    }
    outAt = Date.now()
    out.value = withTiming(1, { duration: OUT_MS, easing: Easing.inOut(Easing.quad) })
  }, [finished])
  return <TileWall out={out} />
}

export function Tilework({ take, sweep, onSwitch, onDone }: OpeningSceneProps) {
  const beats = BEATS[take]

  useEffect(() => {
    sweep.value = 0
    sweep.value = withDelay(
      beats.wait,
      withTiming(1, { duration: beats.lay, easing: Easing.inOut(Easing.quad) }),
    )
    // The scheme is the panel's from the first frame; there is no screen to turn over.
    onSwitch()
    const done = setTimeout(onDone, beats.done)
    return () => {
      clearTimeout(done)
      sweep.value = 1
    }
  }, [])

  return <View className="absolute inset-0" pointerEvents="none" aria-hidden />
}
