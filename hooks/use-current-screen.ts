import { useEffect } from 'react'

import type { ScreenIntro } from '@/hooks/use-intro-standing'
import type { ScreenControl } from '@/hooks/use-run-control'
import type { ScreenDialogs } from '@/hooks/use-screen-dialogs'
import { setScreen } from '@/lib/analytics'
import { currentScreen, type MachineScreen } from '@/lib/current-screen'

// The machine's top-level state as the derivation reads it. `ready` has no flag of its
// own on the control, so it is whatever is left over.
const machineScreen = ({
  isMenu,
  isPlaying,
  isPaused,
  isGameOver,
}: ScreenControl): MachineScreen => {
  if (isMenu) return 'menu'
  if (isPlaying) return 'playing'
  if (isPaused) return 'paused'
  if (isGameOver) return 'gameOver'
  return 'ready'
}

// Tells analytics which screen is showing, every time it changes — see
// lib/current-screen.ts. Read off the state the game screen already holds, so no screen
// has to remember to announce itself.
export function useCurrentScreen({
  control,
  dialogs,
  intro,
}: {
  control: ScreenControl
  dialogs: ScreenDialogs
  intro: ScreenIntro
}) {
  const screen = currentScreen({
    splashDone: dialogs.splashDone,
    machine: machineScreen(control),
    tutorial: control.tutorial,
    menuOverlay: dialogs.menuOverlay,
    titleDialog: dialogs.titleDialog,
    feedbackOpen: dialogs.feedbackOpen,
    adventureOpen: dialogs.adventureOpen,
    multi: {
      waiting: intro.showMultiWaiting,
      game: intro.showMultiGame,
      menu: intro.showMultiMenu,
      results: intro.showMultiResults,
    },
  })
  useEffect(() => {
    setScreen(screen)
  }, [screen])
}
