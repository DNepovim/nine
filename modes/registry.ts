import type { MessageDescriptor } from '@lingui/core'
import { msg } from '@lingui/core/macro'

import { CHALLENGES } from './challenges/catalog'
import { isOpenMode } from './challenges/define'
import { ACCURACY } from './definitions/accuracy'
import { ADVENTURE } from './definitions/adventure'
import { SPEED } from './definitions/speed'
import { TRAINEE } from './definitions/trainee'
import { TUTORIAL } from './definitions/tutorial'
import type { DialSpec } from './dial'
import type { Difficulty } from './difficulty'
import { resolveRules, type RunRules } from './rules'
import type {
  Capabilities,
  Headline,
  MarkKind,
  Measure,
  ModeDefinition,
  ModeEngine,
  OpeningKind,
  SchemeKind,
  Submode,
  TargetForm,
} from './types'

// Every mode the app knows, and the one place that knows how many there are.
//
// A registry rather than a table keyed by a union, because the union was the ceiling: a
// `Record<Mode, …>` has to be edited for every mode added, and a **challenge** — a mode
// on the app for a day — cannot be in a union written at build time at all. So a mode is
// a value registered here, and everything that used to index a table now asks the
// registry.

// The modes the game machine runs, in the order the intro lists them. A tuple rather
// than an array so `Mode` stays a union of exactly these ids.
const TARGET_MODES = [TRAINEE, ACCURACY, SPEED] as const

// A mode of the game machine. Still a union, and still exhaustive over the permanent
// ones — the tables that genuinely are per-mode (an icon each, a shot each, which mode
// the game-over screen dares you into) keep their exhaustiveness, and adding a slice to
// the tuple above is what tells them to.
export type Mode = (typeof TARGET_MODES)[number]['id']

export const MODE_ORDER: Mode[] = TARGET_MODES.map((mode) => mode.id)

// Any mode at all, by name — including adventure, which is on another engine, and a
// challenge, whose id nobody wrote down at build time. Anything that merely *carries* a
// mode (a stored run, a stat row, an analytics event) takes this; anything that has to
// have an answer for each of them takes `Mode`.
//
// A union of the names this build knows with "any other string", rather than plain
// `string`: a challenge's id has to fit, and an editor should still offer the four names
// that are always there when one is being typed out.
export type ModeId = PermanentModeId | (string & NonNullable<unknown>)

// The modes that keep a board. Trainee is unscored, so it has no leaderboard, no rank
// and no medal — every board-shaped question in the app is really about these two.
//
// Written out rather than filtered off `capabilities.scored`, because a filter produces
// an array and this has to produce a type. A test holds the two to each other, so a mode
// whose capability says one thing and whose membership here says another fails.
export const SCORED_MODES = ['accuracy', 'speed'] as const satisfies readonly Mode[]
export type ScoredMode = (typeof SCORED_MODES)[number]

// Every permanent mode, whichever engine runs it.
const PERMANENT = [...TARGET_MODES, ADVENTURE] as const

// A mode that is always on the app — what `ModeId` lists by name before widening to any
// string, so an editor offers the four that are always there.
type PermanentModeId = (typeof PERMANENT)[number]['id']

const REGISTRY: ReadonlyMap<ModeId, ModeDefinition> = new Map(
  [...PERMANENT, ...CHALLENGES].map((mode) => [mode.id, mode]),
)

// A mode by name, or null for a name nothing is registered under — a challenge that has
// since been taken down, a stored id from a build that had a mode this one does not.
// Null rather than a throw: a name that has gone is a thing that happens to a player,
// and what should happen to them is landing on the intro.
export const modeById = (id: ModeId): ModeDefinition | null => REGISTRY.get(id) ?? null

// Every mode registered, permanent and challenge alike — what a screen that lists modes
// walks. Challenges come last, which is where a thing that is only here today belongs.
export const allModes = (): readonly ModeDefinition[] => [...REGISTRY.values()]

export const isMode = (value: string): value is Mode =>
  MODE_ORDER.some((mode) => mode === value)

// Whether a name is registered at all. What a stored mode is checked with before a run
// is put back on it.
export const isModeId = (value: string): value is ModeId => REGISTRY.has(value)

// The rules a run of this mode is played under. The engine's one question about a mode,
// and the only one it asks.
//
// A mode on another engine answers null: there are no targets, no clock and no lives to
// resolve, and a caller that got rules back for one would be about to run the wrong
// loop.
export function rulesFor(
  id: ModeId,
  difficulty: Difficulty,
  submode: Submode | null = null,
): RunRules | null {
  const mode = modeById(id)
  if (mode?.engine !== 'targets') return null
  return resolveRules(
    mode.rules,
    mode.id,
    difficulty,
    submode,
    mode.opening !== undefined,
  )
}

// Whether a mode is a **challenge** — one that is on the app for a window and then is
// not, rather than one of the permanent four.
//
// Asked of the window, which is the thing that actually makes a challenge one, rather
// than of the `challenge/` prefix on its id. The prefix is a namespace and the window is
// the definition, and a screen reading the prefix would be parsing a name for a fact the
// registry already holds.
export const isChallenge = (id: ModeId): boolean => modeById(id)?.window != null

// Every mode open right now, in registry order — the intro's pills. Permanent modes
// always; a challenge only inside its window.
export const openModes = (now: number): readonly ModeDefinition[] =>
  allModes().filter((mode) => isOpenMode(mode, now))

// What a run is called on screen: the submode's own name when it has one, the mode's
// otherwise.
//
// One function rather than a check at each screen, because there are two screens showing
// this and a third would have had to be told: the game screen's top bar and the badge on
// the pause screen under it. Anything naming a *board* uses `labelOf` instead — a
// leaderboard, a medal, a challenge — since none of those is ever a submode.
export const runLabel = (id: ModeId, submode: Submode | null): MessageDescriptor =>
  submode?.label ?? labelOf(id)

// What to call a mode nothing is registered under — a challenge whose window closed long
// enough ago that it has been taken out of the catalog. Reachable only from a player's
// own history, which is the one place a name can outlive the thing it named.
const GONE_LABEL = msg`GAME`

export const labelOf = (id: ModeId): MessageDescriptor =>
  modeById(id)?.label ?? GONE_LABEL

// The same name clipped to three letters, for the columns too narrow to spell it: the
// board code on a profile's medal list, an achievement stage beside its bar.
//
// Falls back to `GONE_LABEL` rather than to a code of its own. A mode nothing is
// registered under is already being called GAME wherever it is spelled out, and GAME is
// short enough to sit in the column — a second fallback would be a second word for the
// same absence.
export const codeOf = (id: ModeId): MessageDescriptor => modeById(id)?.code ?? GONE_LABEL

// What kind of mode this is, for the screens and stores that have to ask.
//
// Every `mode === 'trainee'` outside the engine is one of these fields: the best-scores
// strip asks `scored`, the coach asks `coached`, the dial asks `keyHints`, the career
// asks `usesDifficulty`. A name nothing is registered under answers no to all of them,
// which is the safe answer in each case — nothing is shown, nothing is recorded.
export type ModeTraits = Capabilities & {
  usesDifficulty: boolean
  engine: ModeEngine | null
}

const NO_TRAITS: ModeTraits = {
  board: false,
  scored: false,
  coached: false,
  keyHints: false,
  usesDifficulty: false,
  engine: null,
}

export function traitsOf(id: ModeId): ModeTraits {
  const mode = modeById(id)
  if (mode === null) return NO_TRAITS
  if (mode.engine !== 'targets') return { ...NO_TRAITS, engine: mode.engine }
  return {
    ...mode.rules.capabilities,
    usesDifficulty: mode.rules.fixedDifficulty === null,
    engine: 'targets',
  }
}

export const descriptionOf = (id: ModeId): MessageDescriptor =>
  modeById(id)?.description ?? GONE_LABEL

// The dial a run of this mode is played on, or null for a mode with no dial — one on
// another engine, or a name nothing is registered under.
//
// Asked at Hard, and the rung does not matter: no mode varies its dial by difficulty, and
// a mode that pins its own rung resolves to that rung whatever it is handed. Hard rather
// than a parameter because the one caller — the challenge card's mark, which draws the
// dial's own shape — has no difficulty to hand and should not have to invent one.
export const dialOf = (id: ModeId): DialSpec | null => rulesFor(id, 'hard')?.dial ?? null

// The drawing a challenge wears beside its name, or null for one content with its dial.
export const markOf = (id: ModeId): MarkKind | null => modeById(id)?.mark ?? null

// The scene a run of this mode opens with, or null for none. Whether a run actually plays
// it is `RunRules.opens`, which also asks whether a submode is in force.
export const openingOf = (id: ModeId): OpeningKind | null => modeById(id)?.opening ?? null

// Whether an opening begins in the day colours and turns the screen over to the mode's
// **scheme** partway, or is in that scheme from its first frame. The bulb has to be seen
// lit before it goes out, and the screen seen plain before a mirror's edge passes over it; a terminal is simply there.
export const OPENING_STARTS_LIT = {
  lightsOut: true,
  terminal: false,
  passingEdge: true,
  // The rain is already falling on the first frame; the flash is the scene.
  stormFront: false,
  // The frost comes down a screen that is plain until it reaches the foot.
  frostCreep: true,
  // The monitor is on, flat, from the first frame; the shock is the scene.
  defibrillator: false,
  // The sky is there from the first frame; the plane flying in is the scene.
  takeoff: false,
  // The casino is lit from the first frame; the lever is the scene.
  leverPull: false,
  // The sheet is the board's from the first frame; the drawing of it is the scene.
  drawingBoard: false,
  // The wall is the panel's from the first frame; the laying of its tiles is the scene.
  tilework: false,
  // The floor is the ballroom's from the first frame; the lights coming up on it is the scene.
  ballroom: false,
  // The glass is the lamp's from the first frame; the wax warming and rising in it is the scene.
  lavaLamp: false,
} as const satisfies Record<OpeningKind, boolean>

// Whether an opening's **remains** are already drawn under its scene while the run is held **ready**,
// rather than arriving once the scene is over. For a floor the scene is played on: the dance floor
// is the screen the count is given on, not something the count leaves behind.
export const OPENING_REMAINS_FROM_START = {
  lightsOut: false,
  terminal: false,
  passingEdge: false,
  stormFront: false,
  frostCreep: false,
  defibrillator: false,
  takeoff: false,
  leverPull: false,
  drawingBoard: false,
  tilework: false,
  ballroom: true,
  // The lamp's slow wax is what the scene leaves, so it arrives once the scene is over.
  lavaLamp: false,
} as const satisfies Record<OpeningKind, boolean>

// What the rows above the dial wear under each **scheme**: the same one, except that `glass`
// has them all in one blue.
export const SCHEME_BAR = {
  day: 'day',
  dark: 'dark',
  storm: 'stormBar',
  stormBar: 'stormBar',
  frost: 'frostBar',
  frostBar: 'frostBar',
  monitor: 'monitorBar',
  monitorBar: 'monitorBar',
  sky: 'skyBar',
  skyBar: 'skyBar',
  casino: 'casinoBar',
  casinoBar: 'casinoBar',
  dos: 'dos',
  glass: 'glassBar',
  glassBar: 'glassBar',
  drafting: 'draftingBar',
  draftingBar: 'draftingBar',
  azulejo: 'azulejoBar',
  azulejoBar: 'azulejoBar',
  parquet: 'parquetBar',
  parquetBar: 'parquetBar',
  lava: 'lavaBar',
  lavaBar: 'lavaBar',
} as const satisfies Record<SchemeKind, SchemeKind>

// Whether those rows, the keys and the sum wait for the opening's switch to turn over, or are in
// the scheme from the run's first frame. A dark screen's parchment and black keys would give the
// switch away on the lit one the bulb hangs in; a mirror's edge passes over a screen whose keys
// and rows are already glass, so only the ground behind them changes.
export const OPENING_BAR_WAITS = {
  lightsOut: true,
  terminal: true,
  passingEdge: false,
  stormFront: false,
  // The keys and rows are plain under the frost's edge, and turn with the screen.
  frostCreep: true,
  defibrillator: false,
  takeoff: false,
  leverPull: false,
  // The rows above the dial are in the scheme from the first frame; the scene writes them in.
  drawingBoard: false,
  tilework: false,
  // The rows above the dial are in the scheme from the first frame.
  ballroom: false,
  lavaLamp: false,
} as const satisfies Record<OpeningKind, boolean>

// Whether an opening's remains show the run's figures themselves, so the stat the top bar keeps
// under the logo — a count, a clock, an average — is left out. A heart monitor reads the
// patient's vitals off the run; a second readout of the same would only crowd it.
const OPENING_SHOWS_FIGURES = {
  lightsOut: false,
  terminal: false,
  passingEdge: false,
  stormFront: false,
  frostCreep: false,
  defibrillator: true,
  takeoff: false,
  leverPull: false,
  drawingBoard: false,
  tilework: false,
  ballroom: false,
  lavaLamp: false,
} as const satisfies Record<OpeningKind, boolean>

export const showsFigures = (id: ModeId): boolean => {
  const kind = openingOf(id)
  return kind !== null && OPENING_SHOWS_FIGURES[kind]
}

// How this mode's targets are drawn: its own form, or `discs`.
export const targetFormOf = (id: ModeId): TargetForm =>
  modeById(id)?.targetForm ?? 'discs'

// The colours this mode's game screen is played under: its own scheme, or `day`.
export const schemeOf = (id: ModeId): SchemeKind => modeById(id)?.scheme ?? 'day'

// The clock a target gets at the start of a run of this mode, difficulty applied — what
// the slider on the pause screen takes its bounds from, and the figure a mode's own entry
// in the guide quotes. Zero for a mode with no targets at all.
export const baseClockMs = (id: ModeId, difficulty: Difficulty): number =>
  rulesFor(id, difficulty)?.clock.base ?? 0

// Which of the two factors a mode reports as its headline — the figure that floats off a
// hit, and the average its run stats lead with. The one the mode is about.
//
// Does not depend on the rung, so a reader with no difficulty in hand can still ask.
export const headlineOf = (id: ModeId): Headline =>
  rulesFor(id, 'hard')?.scoring.headline ?? 'acc'

// What a **session** of this mode is judged by: the figure its standings are ordered by
// and its places settled on. The score everywhere but a race.
//
// Asked once, by the planner, when a session is booked — the answer is stamped onto the
// row and it is the stamp the server orders by. Nothing on the game screen reads this:
// a measure says how a contest is won, not how a run is played.
//
// 'score' for a mode nothing is registered under, which is the answer every session
// booked before a measure existed carries.
export const measureOf = (id: ModeId): Measure =>
  rulesFor(id, 'hard')?.scoring.measure ?? 'score'

// How many lives a run of this mode starts with — `Number.POSITIVE_INFINITY` in a mode
// that spends none. Three is the fallback for a mode nothing is registered under, which
// is what every scored mode has always started on.
export const startingLives = (id: ModeId, difficulty: Difficulty): number =>
  rulesFor(id, difficulty)?.lives.count ?? 3

// The submode a run is in, from the flag the machine carries.
//
// One submode today, and the machine's context says whether a run is it with a boolean —
// see `tutorial` in machines/game.ts. This is the one place that boolean becomes a
// submode, so a second submode is a change here and nowhere else.
export const runSubmode = (tutorial: boolean): Submode | null =>
  tutorial ? TUTORIAL : null

// The rules a run is played under, always answering.
//
// What every screen and every hook reads. `rulesFor` can answer null — a mode on another
// engine, a name nothing is registered under — and most callers have no sensible way to
// draw nothing, so this falls back to the ordinary scored run instead. Reachable only
// for a challenge whose window closed while a run of it was in progress, or a stored id
// from a build that had a mode this one does not; both land the player on a playable run
// rather than on a blank screen.
export function runRules(id: ModeId, difficulty: Difficulty, tutorial = false): RunRules {
  const submode = runSubmode(tutorial)
  const rules = rulesFor(id, difficulty, submode)
  if (rules !== null) return rules
  const fallback = rulesFor(FALLBACK_MODE, difficulty, submode)
  // Unreachable: the fallback is one of the modes this file's own tuple is built from.
  if (fallback === null) throw new Error('no rules for the fallback mode')
  return fallback
}

// Where a run lands when its own mode cannot be resolved. Accuracy is the game at rest,
// and the mode a fresh install opens on.
const FALLBACK_MODE: Mode = 'accuracy'
