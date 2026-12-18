// The modes package, as one import.
//
// A mode is a value: an identity, a dial, and a complete set of rules — see
// modes/types.ts for the contract and modes/definitions for one file per mode. The
// registry holds them, `rulesFor` resolves one into the rules a run is governed by, and
// the engine reads those rules and never names a mode at all.
//
// Everything here used to be one table in machines/modes.ts plus a `mode === 'trainee'`
// in each of a dozen screens. The split is what makes the twentieth mode cost one file
// rather than a dozen edits — which is what **challenges**, twenty-odd custom modes each
// on the app for a day, needs it to cost. See modes/challenges.

export {
  cellCount,
  cellsOf,
  defineDial,
  dialFactors,
  emptyGrid,
  everyKeyMoved,
  everyRowMoved,
  NINE_DIAL,
  pressGrid,
  setGrid,
  sumOf,
  weightAt,
  weightRows,
  type DialOrientation,
  type DialSpec,
  type Grid,
} from './dial'
export { challengeId, isOpenMode } from './challenges/define'
export { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from './difficulty'
export { CHALLENGE_WORD } from './challenges/define'
export { ADVENTURE_TEASER } from './definitions/adventure'
export { TUTORIAL } from './definitions/tutorial'
export {
  DARK_MULTIPLAYER_GRADIENT,
  darkGradientOf,
  getDifficultyColor,
  gradientOf,
  lerpColor,
  meterInkOf,
  MULTIPLAYER_GRADIENT,
  scoreInkOf,
} from './palette'
export { decayed, RAMP_FLOOR_RATIO, RAMP_HALF_LIFE_HITS } from './ramp'
export {
  allModes,
  baseClockMs,
  codeOf,
  descriptionOf,
  dialOf,
  headlineOf,
  isChallenge,
  isMode,
  isModeId,
  labelOf,
  markOf,
  measureOf,
  MODE_ORDER,
  modeById,
  OPENING_BAR_WAITS,
  OPENING_REMAINS_FROM_START,
  OPENING_STARTS_LIT,
  SCHEME_BAR,
  openingOf,
  showsFigures,
  openModes,
  rulesFor,
  runLabel,
  runRules,
  runSubmode,
  schemeOf,
  SCORED_MODES,
  startingLives,
  targetFormOf,
  traitsOf,
  type Mode,
  type ModeId,
  type ScoredMode,
} from './registry'
export { rampedTimeout, spawnInterval, targetDuration, type RunRules } from './rules'
export {
  FAST_HIT_THRESHOLD,
  STREAK_BROKEN,
  STREAK_TRIGGERED,
  streakMultiplier,
  type StreakFacts,
  type StreakTrigger,
} from './streak'
export { MEASURES, measureFrom } from './types'
export type {
  Headline,
  MarkKind,
  Measure,
  OpeningKind,
  OpeningTake,
  SchemeKind,
  ShotKind,
  Submode,
  TargetForm,
} from './types'
