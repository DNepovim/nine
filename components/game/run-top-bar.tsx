import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeIn, FadeOut, type SharedValue } from 'react-native-reanimated'

import { Arrival } from '@/components/game/arrival'
import { PauseButton } from '@/components/game/pause-button'
import { PencilWipe } from '@/components/game/pencil-wipe'
import { TYPE } from '@/constants/typography'
import { useGlow, useLegible, useScheme } from '@/hooks/use-scheme'
import { cn } from '@/lib/cn'
import { DRAW } from '@/lib/dial-sketch'

// The row every live run is played under: what the run is on the left, the game's name in
// the middle, and the way to stop on the right.
//
// One component for every engine. It was two rows of the same three columns, and the two
// had already drifted — different wrappers, different fades, a wordmark centred by two
// different means. A run shows what it is and offers a way out of itself; neither is a
// thing an engine should have an opinion about.
export function RunTopBar({
  accent,
  title,
  subtitle = null,
  wordmark,
  onPause = null,
  mirrored = false,
  drawn = null,
}: {
  // The run's own colour: the title takes it, and so does the pause button.
  accent: string
  // What the run is. The mode's name, or the submode's — see `runLabel`.
  title: ReactNode
  // Under it, dim: the rung a scored run is on, the place an adventure run is standing in.
  // Null where the run has nothing to add.
  subtitle?: ReactNode
  // NINE's own colour, which is the only thing about this row that differs by rung.
  wordmark: string
  // The way to stop, or null where there is nothing to stop — a run that is already
  // paused, over, or mid-movement with no beat to freeze.
  onPause?: (() => void) | null
  // Whether the row is drawn back to front, on a **mirrored** dial. Its presses go with it, so
  // the pause button works where it is drawn.
  mirrored?: boolean
  // How far an opening has drawn the board, nought to one, where the row is drawn in with it —
  // each item wiped in from its left, one after another. Null for a row that is simply there.
  drawn?: SharedValue<number> | null
}) {
  // Both colours are tuned for the app's light screen; see `useLegible` for a run played
  // under another scheme, which may also draw this whole row in one ink of its own.
  const onScheme = useLegible()
  const { bar } = useScheme().inks
  const shown = bar ?? onScheme(accent)
  const mark = bar ?? onScheme(wordmark)
  const glow = useGlow()
  return (
    <View
      className="flex-row items-center"
      style={mirrored ? { transform: [{ scaleX: -1 }] } : undefined}
    >
      <Arrival order={1} from="above" className="flex-1">
        <PencilWipe progress={drawn} window={DRAW.title}>
          <Text
            selectable={false}
            className={TYPE.button}
            style={[{ color: shown }, glow]}
          >
            {title}
          </Text>
          {/* Clipped rather than wrapped: a second line here would push the whole row
            down. */}
          {subtitle !== null && (
            <Text
              selectable={false}
              numberOfLines={1}
              className={cn(TYPE.label, 'text-dim')}
            >
              {subtitle}
            </Text>
          )}
        </PencilWipe>
      </Arrival>
      {/* The game's name, the one string that is the same in every language. The tracking
          is added after every letter, the E included, so the word sits in a box 8px wider
          than itself on the right. Matching that on the left is what actually centres the
          letters between the two flex-1 columns; without it they hang 4px to the left. */}
      <Arrival order={2} from="above">
        <PencilWipe progress={drawn} window={DRAW.name}>
          <Text
            selectable={false}
            className="pl-[8px] font-mono text-[24px] font-black tracking-[8px]"
            style={[{ color: mark }, glow]}
          >
            NINE
          </Text>
        </PencilWipe>
      </Arrival>
      {/* The way out, balancing the title block on the left. The column keeps its width
          whether the button is there or not, so nothing else in the row moves — and the
          button fades rather than blinking, because in some runs it comes and goes
          between beats. */}
      <Arrival
        order={3}
        from="above"
        className="flex-1 flex-row items-center justify-end"
      >
        {onPause !== null && (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)}>
            <PencilWipe progress={drawn} window={DRAW.menu}>
              <PauseButton color={shown} onPress={onPause} />
            </PencilWipe>
          </Animated.View>
        )}
      </Arrival>
    </View>
  )
}
