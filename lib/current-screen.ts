// Which screen the player is looking at, in the words CLAUDE.md gives the screens — one
// answer for the whole app, read off state the game screen already holds rather than
// announced by each screen as it mounts. Analytics registers it as `current_screen` so
// every event, and every error above all, says where the player was.
//
// Snake case because it is a warehouse value, the same spelling `screen_opened` uses for
// the overlays the two share. `current_screen` rather than `screen`: `screen_opened` and
// `button_pressed` already carry a `screen` of their own, and an event property silently
// beats a super property of the same name.

import { OVERLAY_SCREENS, type MenuOverlayName } from '@/lib/intro-standing'

// The game machine's top-level states — see machines/game.ts.
export type MachineScreen = 'menu' | 'ready' | 'playing' | 'paused' | 'gameOver'

export type CurrentScreen =
  | 'splash'
  | 'intro'
  | 'game'
  | 'tutorial'
  | 'pause'
  | 'game_over'
  | 'feedback'
  | 'achievements'
  | 'medals'
  | 'adventure'
  | 'waiting_room'
  | 'multiplayer_game'
  | 'multiplayer_pause'
  | 'multiplayer_results'
  | (typeof OVERLAY_SCREENS)[Exclude<MenuOverlayName, 'none'>]

export type ScreenFacts = {
  splashDone: boolean
  machine: MachineScreen
  tutorial: boolean
  menuOverlay: MenuOverlayName
  titleDialog: 'none' | 'medals' | 'achievements'
  feedbackOpen: boolean
  adventureOpen: boolean
  multi: { waiting: boolean; game: boolean; menu: boolean; results: boolean }
}

// A held run (`ready`) is the game screen playing its opening, so it reads as the game.
const MACHINE_SCREENS = {
  menu: 'intro',
  ready: 'game',
  playing: 'game',
  paused: 'pause',
  gameOver: 'game_over',
} as const satisfies Record<MachineScreen, CurrentScreen>

// Top of the stack first: whatever is drawn over everything else is what the player sees.
// The splash covers the app until it is done; feedback floats over any screen; a shared
// run and the adventure map are mounted over the intro; a menu overlay or a title dialog
// covers the intro or the pause screen; under all of them is the machine's own screen.
export function currentScreen(facts: ScreenFacts): CurrentScreen {
  const { multi } = facts
  if (!facts.splashDone) return 'splash'
  if (facts.feedbackOpen) return 'feedback'
  if (multi.waiting) return 'waiting_room'
  if (multi.game) return multi.menu ? 'multiplayer_pause' : 'multiplayer_game'
  if (multi.results) return 'multiplayer_results'
  if (facts.adventureOpen) return 'adventure'
  if (facts.menuOverlay !== 'none') return OVERLAY_SCREENS[facts.menuOverlay]
  // The title dialogs belong to the intro and nothing else opens them.
  if (facts.machine === 'menu' && facts.titleDialog !== 'none') return facts.titleDialog
  const screen = MACHINE_SCREENS[facts.machine]
  return screen === 'game' && facts.tutorial ? 'tutorial' : screen
}
