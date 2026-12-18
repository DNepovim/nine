import { Ionicons } from '@expo/vector-icons'
import { Trans } from '@lingui/react/macro'
import { Text, View } from 'react-native'

import { PauseMark } from '@/components/overlays/pause-mark'
import { RunScreen } from '@/components/overlays/run-screen'
import { TrackedPressable } from '@/components/tracked-pressable'
import { ADVENTURE_INK, DIM_INK } from '@/constants/colors'
import { TYPE } from '@/constants/typography'
import { cn } from '@/lib/cn'
import { adventureStats } from '@/lib/run-stats'
import { darkGradientOf } from '@/modes'

// An adventure run, stopped.
//
// The screen every run in the app stops on — `RunScreen` — with adventure's own four things
// in it: the mark, the depth where a score goes, the two figures a run of this leaves,
// and the one way back in over the one way out. What it leaves off is everything adventure
// does not have: no board, no high scores, no medals, no dial options.
//
// It used to be the whole screen copied out, and the copy had drifted — the depth was
// sitting in a framed card while every other run's score glowed. The shell owns that
// decision now, so there is nothing here to get wrong.
export function AdventurePaused({
  depth,
  strikes,
  taken,
  playedMs,
  onContinue,
  onEnd,
}: {
  depth: number
  strikes: number
  // How many walled villages this run took. Beside the strikes because it is the
  // same kind of claim: not what the run was worth, but what it did.
  taken: number
  playedMs: number
  onContinue: () => void
  onEnd: () => void
}) {
  return (
    <RunScreen
      overRun
      head={<PauseMark gameMode="adventure" />}
      // Depth where the game puts its score, because it is what the run is worth — and
      // captioned, because unlike a score it is not obvious what the number counts.
      score={{
        value: depth,
        color: ADVENTURE_INK,
        caption: <Trans>CROSSROADS DEEP</Trans>,
      }}
      stats={adventureStats(strikes, taken, playedMs)}
      gradient={darkGradientOf('adventure')}
      cta={{ label: <Trans>CONTINUE</Trans>, onPress: onContinue }}
      // The label says what this does, the icon says where it lands — the same pairing
      // the game's own pause screen ends a run with, because a player looking for the way
      // out of a run should meet it in the same clothes wherever they are.
      exits={
        <TrackedPressable id="adventure_paused.end_run" onPress={onEnd} hitSlop={10}>
          <View className="flex-row items-center gap-1">
            <Ionicons name="home-outline" size={10} color={DIM_INK} />
            <Text selectable={false} className={cn(TYPE.quietAction, 'text-dim')}>
              <Trans>END RUN</Trans>
            </Text>
          </View>
        </TrackedPressable>
      }
    />
  )
}
