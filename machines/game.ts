import { isNonEmptyArray } from 'narrowland'
import { assign, createMachine } from 'xstate'

import { TUTORIAL_TARGETS } from '@/constants/tutorial'
import { idSeed, seeded } from '@/lib/rng'
import { scrambleGrid } from '@/lib/scramble'
import { driftedValue, isFresh, type Drift, type Heading } from '@/lib/target-drift'
import { tutorialBoardEntry } from '@/lib/tutorial-board'
import {
  emptyGrid,
  everyKeyMoved,
  everyRowMoved,
  FAST_HIT_THRESHOLD,
  NINE_DIAL,
  pressGrid,
  runRules,
  runSubmode,
  setGrid,
  STREAK_BROKEN,
  STREAK_TRIGGERED,
  streakMultiplier,
  sumOf,
  targetDuration,
  traitsOf,
  TUTORIAL,
  type DialSpec,
  type Difficulty,
  type Grid,
  type ModeId,
  type RunRules,
  type StreakFacts,
  type Submode,
} from '@/modes'

import { accuracyFactor, computeHitPoints, computePar, speedFactor } from './scoring'

// The engine. One state machine for every mode on it, and it names none of them: what a
// run is governed by arrives as a `RunRules` (see modes/rules.ts), so a mode the machine
// has never heard of — a challenge registered this morning — runs correctly.
//
// The mode a run is in is still on the context, because the score, the board and the
// career all have to be told which mode they belong to. Nothing in here branches on it.

// What this run is played under. Resolved on each read rather than kept on the context:
// it is a pure function of the mode, the rung and the submode, all three of which are
// already there, and a copy on the context would be a second thing to keep in step.
const rulesOf = (context: Context): RunRules =>
  runRules(context.mode, context.difficulty, context.tutorial)

export type Target = {
  id: number
  // Which target of **this run** it is, counted from nought. Not `id`, which climbs for
  // the life of the machine and never restarts — see `nextTargetId`, where the reason
  // is written down. A **drill** is indexed by this: its nine are the same nine every
  // run, so the second run's first card has to be the drill's first card and not its
  // tenth.
  //
  // On the target rather than worked out by whoever needs it, so the spawner choosing a
  // value and the board drawing it read the same number and cannot disagree.
  seq: number
  value: number
  spawnedAt: number // ms timestamp — drives the countdown / speed factor
  // The clock this target was given, fixed when it spawned. Stored per target rather
  // than read from the mode, because Speed's timeout shrinks as the run goes on and a
  // target already in flight must keep the ring it started with.
  duration: number
  refAt: number // reference moment (spawn, or the last time any target was hit)
  refGrid: Grid // dial snapshot at the reference moment
  par: number // optimal steps from refGrid to value (fixed at reference time)
  userSteps: number // button changes since the reference moment
  // Which way its number **drifts**: up, down, or not at all — 0 on every mode but one
  // whose rules name a `spawn.drift`. Fixed when the target is dealt. `value` above stays
  // the number it arrived as; the number now is `driftedValue`.
  drift: Drift
}

export type DifficultyStats = {
  score: number
  hits: number
  accSum?: number
  spdSum?: number
}

// The player's best on each board, keyed by mode and then by rung.
//
// Keyed by name rather than exhaustive over a union of modes, which is what it was. Two
// reasons, and the second is the one that forced it: a twentieth mode should not mean
// editing this shape, and a **challenge**'s id is not in any union written at build time
// — so a store that insisted on one could not hold a challenge's best at all.
//
// Sparse, so a board nobody has played has no entry rather than a row of noughts. Read
// it through `bestOn`, which answers for an absent board the same way it answers for an
// unplayed one.
export type Stats = Readonly<
  Record<string, Readonly<Partial<Record<Difficulty, DifficultyStats>>>>
>

const NO_BEST: DifficultyStats = { score: 0, hits: 0 }

// A board's best, or a blank one for a board never played. The one way `Stats` is read:
// an absent mode, an absent rung and a rung with nothing on it are the same answer, and
// no caller should have to tell them apart.
export const bestOn = (
  stats: Stats,
  mode: ModeId,
  difficulty: Difficulty,
): DifficultyStats => stats[mode]?.[difficulty] ?? NO_BEST

// A player with no history. Exported for the dev gallery, which needs a blank one to
// stand in for a real player's figures — see dev/gallery.tsx.
export const emptyStats = (): Stats => ({})

// One hit's worth of feedback for the UI's floating "+points" animation.
export type HitInfo = {
  points: number
  progress: number
  bonus: boolean
  multiplier: number
  accFactor: number
  spdFactor: number
  // What the hit cost and what it could have cost. The accuracy factor blends the
  // two into a fraction; Trainee's coach needs the figures themselves to be able to
  // say "4 would have done".
  steps: number
  par: number
  // The board the par was measured from, and what was being reached for. Carried
  // rather than solved here so the route is only worked out for the rare hit whose
  // debrief actually shows it — the coach calls computeRoute on these.
  refGrid: Grid
  value: number
  // The number it read when it was taken — `value` on every run but a **drifting** one,
  // where it is wherever the number had got to. What the card shows as it leaves.
  shown: number
  // Whether this is the hit that just cost a life — Accuracy's wasteful-hit rule
  // (DIFFICULTIES[difficulty].wastefulThreshold). One life is lost per batch no
  // matter how many hits in it crossed the bar, so at most one hit in a batch ever
  // carries this; the UI needs it to know which floating stat to attach the reason to.
  costLife: boolean
}
export type HitBatch = { seq: number; hits: HitInfo[] }

// What a run opens its player-set clock on: practice's own resolved clock, which is the
// figure the slider on the pause screen starts from.
const PLAYER_CLOCK_DEFAULT_MS = runRules('trainee', 'easy').clock.base

// The stored bests, merged in.
//
// A board belonging to a mode that keeps none is dropped rather than merged — which is
// what used to be spelled out as "trainee's persisted best is deliberately dropped".
// Trainee no longer records one, but players from before that change still have a value
// on disk, and loading it would keep firing the personal-best celebration on the first
// hit of a practice run. Stated as the rule rather than as that mode's name, so a
// challenge that keeps no board is handled by the same line.
//
// A mode nothing is registered under is dropped too: its boards are not addressable and
// writing them back would keep them on disk forever.
const hydrateStats = (current: Stats, stored: Partial<Stats>): Stats => {
  const merged: Record<string, Partial<Record<Difficulty, DifficultyStats>>> = {
    ...current,
  }
  for (const [mode, boards] of Object.entries(stored)) {
    if (boards === undefined || !traitsOf(mode).board) continue
    merged[mode] = { ...merged[mode], ...boards }
  }
  return merged
}

// The target a run starts holding, for a submode whose **setup** has one. Dealt here rather
// than by the spawner because the spawner rolls a value, and a lesson's first target is
// not a roll.
const setupTargets = (
  rules: RunRules,
  setup: NonNullable<Submode['setup']>,
  id: number,
  duration: number,
  now: number,
): Target[] => [
  {
    id,
    // The first target of the run, dealt before the spawner has run at all.
    seq: 0,
    value: setup.target,
    spawnedAt: now,
    duration,
    refAt: now,
    refGrid: setup.grid,
    par: computePar(rules.dial, setup.grid, setup.target),
    userSteps: 0,
    // The tutorial's own target, which no drifting mode deals.
    drift: 0,
  },
]

type Context = {
  grid: Grid
  hits: number
  score: number
  stats: Stats // best { score, hits } per mode × difficulty (best by score)
  // Which mode this run is. A name rather than one of three, because a run may be of a
  // challenge — a mode registered for a day, whose id nobody wrote down at build time.
  // Nothing in the machine branches on it; what the run is governed by is `rulesOf`.
  mode: ModeId
  difficulty: Difficulty
  // How long a target lasts, in ms, in a mode whose clock the player sets — see
  // `clock.playerSet`. Trainee is the one today: practice is the one place where the
  // clock is the player's to choose rather than the thing being tested. Every other mode
  // reads `rampedTimeout`, which is the run's own difficulty and cannot be negotiated
  // with.
  playerClockMs: number
  // This run is the tutorial — the one a first launch offers. A **submode**: everything
  // else about it is Trainee, down to the colour, so `mode` stays `trainee` and every
  // rule that asks about the mode keeps the answer it already had. What it changes is a
  // `RulesPatch` in modes/definitions/tutorial.ts, laid over Trainee by `rulesOf`, so
  // nothing in here reads this flag except to pick the submode.
  tutorial: boolean
  lives: number
  streak: number
  // The longest streak this run has reached. `streak` is the one running now and goes
  // back to nothing every time it breaks, so by game over it says nothing about how the
  // run went — this is what the career store folds in.
  maxStreak: number
  // Hits that landed on a streak, over the whole run — `streak` only knows the one
  // running now. It is what says whether a run was played well or merely played.
  strikes: number
  accSum: number
  spdSum: number
  // The best any single hit of this run managed, on each of the two factors the score
  // is blended from. A sum says how the run went on average; these say how well it can
  // be played, which is the number a player chases. Kept as the raw 0–1 factors the
  // scoring returns — the screens showing them are what turn them into a percentage.
  //
  // Both are a high-water mark, so a worse hit after them changes nothing.
  bestAcc: number
  bestSpd: number
  targets: Target[]
  // How many targets **this run** has been dealt. Reset by every fresh run, where
  // `nextTargetId` deliberately is not.
  //
  // Two counters rather than one, and they answer two different questions. An id has to
  // be unique for as long as the display list might still be holding it — a restart
  // leaves the last run's targets animating off, and an id dealt twice reads to that
  // list as the departing target rather than the arriving one. A **drill** needs the
  // opposite: a number that starts again with the run, because its nine are the same
  // nine every time. Using the id for both is what left a second run of a drilled mode
  // with no targets at all, its index already past the end of the list.
  dealt: number
  nextTargetId: number
  hitBatch: HitBatch
  // How much of this run has been spent actually playing, not counting time in the
  // pause menu — finalized into here the instant `playing` is left, so a screen that
  // reads it while paused or over sees a number that has already stopped moving.
  elapsedMs: number
  // When the run's current active stretch began — set on START/RESTART/RESUME, folded
  // into `elapsedMs` and cleared back to null on PAUSE and on reaching gameOver. Null
  // whenever the run is not actively being played, which is also how a screen showing
  // `elapsedMs` can tell it is reading a finished number rather than a moving target.
  playingSince: number | null
  // When the run was paused, or null while it is being played. What RESUME hands the
  // targets their clocks back from — see `resumeClocks`.
  pausedAt: number | null
  // Which run this is, counted from the first. Nothing inside the machine reads it: it
  // is for the per-run bookkeeping kept outside — the achievements' tally and its frozen
  // career — which has no other way to tell one run from the next. PLAY AGAIN goes
  // straight from `gameOver` to `playing` and RESTART from a pause never leaves
  // `playing` at all, so there is no commit where a watcher sees no run in progress.
  runSeq: number
  // What this run is called on the server, for as long as it lasts. `runSeq` cannot do
  // the job: it counts runs within a launch and starts again at zero on the next one, so
  // it says nothing about which run a device means.
  //
  // Handed in on START and RESTART rather than minted here, for the same reason `now` is
  // — the machine reads no clocks and no randomness. It is put away with the run and
  // comes back with it (lib/saved-run.ts), because a run is posted to the counters while
  // it is still being played: a run resumed under a second name would be counted twice.
  // Empty outside a run, which is the one state nothing ever posts from.
  runId: string
}

// The slice of a run worth putting back when the app is opened on one it was closed on
// — everything that says where the run stood, and nothing that is kept under a key of
// its own (`stats`, `playerClockMs`) or that describes the last press rather than the
// run (`hitBatch`). Written and read by lib/saved-run.ts.
export type RestoredRun = Pick<
  Context,
  | 'grid'
  | 'hits'
  | 'score'
  | 'mode'
  | 'difficulty'
  | 'tutorial'
  | 'lives'
  | 'streak'
  | 'maxStreak'
  | 'strikes'
  | 'accSum'
  | 'spdSum'
  | 'bestAcc'
  | 'bestSpd'
  | 'targets'
  | 'nextTargetId'
  | 'dealt'
  | 'elapsedMs'
  | 'runSeq'
  | 'runId'
>

type Event =
  // `tutorial` opens the run as the tutorial rather than as plain practice. Sent by the
  // welcome, and by the guide's TRY IT button; absent everywhere else, which is a
  // scored-or-practice run as before.
  | { type: 'START'; now: number; runId: string; tutorial?: boolean }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'RESTART'; now: number; runId: string }
  // The opening has ended (or was skipped): a **ready** run starts its clock now.
  | { type: 'BEGIN'; now: number }
  // The run's **session** window has shut. Ends the run where it stands, which is the one
  // way into game over that is not about the run at all: the player did nothing wrong and
  // nothing ran out on the board — the contest simply stopped accepting scores.
  //
  // Carried by the run rather than decided by the machine, and no mode is named: what
  // selects it is the run having a session, which is a fact about the run. The machine has
  // never heard of a session and does not learn about one here; it is told that this run
  // is over, in the same words a last life would use.
  | { type: 'EXPIRE'; now: number }
  // The run has ended by something drawn behind it, not by anything on the board: a plane
  // flown into the ground. Takes every life and ends the run where it stands, whatever it had
  // left. Sent by an opening's remains, which the machine knows nothing of.
  | { type: 'CRASH'; now: number }
  // The player has pulled a lever that **shuffles** the dial: every key onto a digit it was not
  // showing, as a hit does on a dial that scrambles, with no hit. Ignored on any other dial.
  | { type: 'SHUFFLE'; now: number }
  | { type: 'MENU' }
  | { type: 'SET_MODE'; mode: ModeId }
  | { type: 'SET_DIFFICULTY'; difficulty: Difficulty }
  | { type: 'SET_PLAYER_CLOCK'; ms: number; now: number }
  | { type: 'HYDRATE_STATS'; stats: Partial<Stats> }
  | { type: 'RESTORE'; run: RestoredRun; now: number }
  | { type: 'PRESS'; index: number; delta: 1 | -1; now: number }
  | { type: 'SET_CELL'; index: number; value: number; now: number }
  // `drift` is the dealt target's direction, left out for a target that holds still.
  | { type: 'ADD_TARGET'; value: number; at: number; drift?: Heading }
  // A **drifting** number has just moved: whatever now reads the sum on the dial is taken.
  | { type: 'TICK'; now: number }
  // Puts a tutorial back on a board the player has already played — the stepper's one
  // event. `board` is the hit count being returned to, counted from nought, so it is the
  // same index that addresses TUTORIAL_TARGETS and LESSON_AFTER_HIT.
  | { type: 'REWIND'; board: number; now: number }
  | { type: 'TARGET_EXPIRED'; id: number; now: number }
  // The glass was tapped where no target stands, on a run whose rules charge a life for it.
  // Ignored anywhere else, so a stray send can never cost a life a mode does not take.
  | { type: 'GLASS_TAPPED'; now: number }

// The machine's `send` function, for hooks that dispatch events.
export type GameSend = (event: Event) => void

// Per-game reset; mode, difficulty and stats are intentionally omitted so assign
// leaves them untouched.
//
// The hit batch is emptied but keeps its seq. The seq keys the UI's celebration and
// floating-point animations, so it has to keep climbing across games — but the hits
// themselves describe a press made in the *previous* run, and possibly in another
// mode, since nothing else clears them. Carrying them into a new run opened it with
// a stale hit already on Trainee's stat row and still able to earn a confetti
// shower, before the player had touched the dial.
//
// `tutorial` is handed in rather than carried over, because it is the one thing about a
// fresh run that the event decides and the last run cannot: START says whether this is
// the tutorial, and RESTART hands back what the run being restarted was.
const freshGame = (context: Context, now: number, tutorial: boolean, runId: string) => {
  const rules = rulesOf({ ...context, tutorial })
  // A submode may open the run holding a board and a target of its own — the tutorial
  // does, because a dial of zeros is the one position where every key looks alike and
  // nothing on it has happened yet. Every other run opens on zeros with an empty board
  // for the spawner to fill.
  const setup = runSubmode(tutorial)?.setup ?? null
  return {
    grid: setup?.grid ?? emptyGrid(rules.dial),
    tutorial,
    hits: 0,
    score: 0,
    lives: rules.lives.count,
    streak: 0,
    maxStreak: 0,
    strikes: 0,
    accSum: 0,
    spdSum: 0,
    bestAcc: 0,
    bestSpd: 0,
    targets:
      setup === null
        ? ([] as Target[])
        : setupTargets(rules, setup, context.nextTargetId, context.playerClockMs, now),
    // Cleared off the board, but the counter keeps climbing for the same reason the hit
    // batch's seq does: the UI keys a target's animations on its id, and a restart from a
    // pause leaves the last run's targets still animating off. An id dealt twice would
    // read to the display list as the departing target, not the arriving one. A submode
    // that opens holding a target spends one on it.
    nextTargetId: context.nextTargetId + (setup === null ? 0 : 1),
    dealt: setup === null ? 0 : 1,
    hitBatch: { seq: context.hitBatch.seq, hits: [] as HitInfo[] },
    elapsedMs: 0,
    playingSince: now,
    pausedAt: null,
    runSeq: context.runSeq + 1,
    runId,
  }
}

// Whether the run about to be dealt **opens** — plays its mode's opening while held
// **ready**. Asked of the fresh run's rules, so the tutorial (a submode) never does, and
// asked of the context as the dealing event leaves it, so a SET_MODE sent just before
// START is the mode that answers.
const opensFresh = (context: Context, tutorial: boolean): boolean =>
  rulesOf({ ...context, tutorial }).opens

// A fresh run held **ready**: everything `freshGame` deals, with the clock not started.
// `playingSince` is null exactly as it is outside `playing`, and BEGIN sets it.
const dealHeld = (context: Context, now: number, tutorial: boolean, runId: string) => ({
  ...freshGame(context, now, tutorial, runId),
  playingSince: null,
})

// Folds the run's current active stretch into `elapsedMs` and clears `playingSince`,
// which is what every exit from `playing` needs to do to the clock. `playingSince` is
// only ever null while the state machine itself is not in `playing`, so a context this
// runs against always has one — the fallback exists for the type, not for a real case.
const stopClock = (context: Context, now: number) => ({
  elapsedMs: context.elapsedMs + (now - (context.playingSince ?? now)),
  playingSince: null,
})

// The same, for the one exit that is coming back: a pause also has to remember when it
// began, or RESUME has no way of knowing how long the board has been standing still.
const pauseClock = (context: Context, now: number) => ({
  ...stopClock(context, now),
  pausedAt: now,
})

// Hands every target back the clock it was stopped with.
//
// A target's countdown is `now - spawnedAt` measured against its duration, and `now`
// keeps moving while the run is paused — so a board frozen for a minute comes back
// having spent a minute nobody played. The ring the player watches froze correctly (it
// is a Reanimated clock, cancelled the moment the run stops being active), which is
// exactly how the two came to disagree: the pie showed half a clock left and the hit
// scored as though there were none.
//
// Sliding both of a target's moments forward by the time spent away leaves every reading
// where it was, which is what the pause screen promises — a pause costs nothing and
// gives nothing.
const resumeClocks = (context: Context, now: number): Target[] => {
  const away = now - (context.pausedAt ?? now)
  if (away <= 0) return context.targets
  return context.targets.map((target) => ({
    ...target,
    spawnedAt: target.spawnedAt + away,
    refAt: target.refAt + away,
  }))
}

// Puts a live target on a clock of `ms` without moving its ring: the time it has used
// is scaled by the same factor as the time it was given, so `timeLeft / duration` comes
// out exactly where it was. A target that spawned this instant stays full, one a hair
// from running out stays a hair from running out.
const rescaleClock = (target: Target, ms: number, now: number): Target => {
  if (target.duration <= 0 || ms === target.duration) return target
  const ratio = ms / target.duration
  return {
    ...target,
    duration: ms,
    spawnedAt: now - (now - target.spawnedAt) * ratio,
  }
}

const bestByScore = (
  prev: DifficultyStats,
  score: number,
  hits: number,
  accSum: number,
  spdSum: number,
): DifficultyStats => (score > prev.score ? { score, hits, accSum, spdSum } : prev)

// How much of a target's clock is left when a press lands on it, which is what the speed
// half of its points is measured from. Each target is scored against the clock it was
// given, not the run's current one.
//
// A target in a run whose clock does not run down is scored as if none of it had gone,
// because none of it had: measuring against the wall clock instead would let the speed
// half decay to nothing while the player reads the board — the very thing taking the
// clock away was meant to allow.
const clockLeft = (target: Target, rules: RunRules, now: number): number =>
  rules.clock.countsDown
    ? Math.max(0, target.duration - (now - target.spawnedAt))
    : target.duration

// What a hit batch did, as far as the streak rules care.
//
// Read off the figures the scoring loop has already worked out rather than tracked beside
// it. Three flags carried through that loop as mutable `let`s were three more branches in
// a function that is already the busiest in the engine, and every one of them was a
// restatement of something `perTarget` was about to record anyway.
//
// Each `all*` opens false on an empty batch through `anyHit`, which is what stops a frame
// with no hit in it extending a chain — `[].every(…)` is true, and a streak built on a
// vacuous truth would climb while the player did nothing.
const streakFactsOf = (
  perTarget: readonly {
    steps: number
    par: number
    spdFactor: number
    refGrid: Grid
    fresh: boolean
  }[],
  // The dial the run is played on, for the two facts that are about its shape rather than
  // about the numbers a hit came to.
  dial: DialSpec,
  newGrid: Grid,
  clearedBoard: boolean,
): StreakFacts => {
  const anyHit = isNonEmptyArray(perTarget)
  return {
    anyHit,
    allOptimal: anyHit && perTarget.every((t) => t.steps === t.par),
    allFast: anyHit && perTarget.every((t) => t.spdFactor >= FAST_HIT_THRESHOLD),
    // Measured from each target's own reference grid, not from the start of the run: a
    // route is what happened since that target went up, which is the window `par` and
    // `userSteps` are counted over too.
    allWhole: anyHit && perTarget.every((t) => everyKeyMoved(t.refGrid, newGrid)),
    allSpread: anyHit && perTarget.every((t) => everyRowMoved(dial, t.refGrid, newGrid)),
    allFresh: anyHit && perTarget.every((t) => t.fresh),
    clearedBoard,
  }
}

// Applies a new grid: scores any targets whose value equals the new sum, resets
// the reference for surviving targets when a hit happened, applies streak multiplier,
// and emits a hit batch for the UI.
// Whether a press has ended the run.
//
// Two ways, and a mode uses one or the other rather than both. Every mode that spends
// lives ends when they are gone. A **drilled** mode ends when its drill is spent and
// the board is clear — a session's nine are the whole run, so there is nothing left to
// play once the last of them is down, and nothing would ever take a life anyway.
//
// `nextTargetId` is read off the context rather than the result, because `applyGrid`
// deals nothing: it is the count of targets this run has been given, and the board going
// empty with that count at the drill's length is the run finishing rather than a board
// that happens to be clear between arrivals.
const runOver = (
  context: Context,
  after: { lives: number; targets: readonly Target[] },
): boolean => {
  const drill = rulesOf(context).spawn.drill
  // `dealt`, not `nextTargetId`. The two differ by exactly one thing and it is the one
  // that matters here: `nextTargetId` deliberately keeps climbing between runs, so that a
  // restart cannot hand out an id the display is still animating off the last run's board
  // — see `freshGame`. Measured against it, the second drilled run of a sitting began
  // already over the line and ended the instant its board first went clear. `dealt` is
  // reset by every fresh run, which is what "this run has had its nine" actually means.
  if (drill !== null) return drillDone(drill, context.dealt, after.targets)
  return after.lives <= 0
}

const drillDone = (drill: number, dealt: number, targets: readonly Target[]): boolean =>
  dealt >= drill && targets.length === 0

// Whether a **drift** has just brought some target onto the sum already dialled. Asked by
// `TICK` before it does anything, so a tick that lands on nothing leaves the run exactly
// as it was — no hit batch, no reference reset, nothing for the screen to react to.
const driftLanded = (context: Context, now: number): boolean => {
  const rules = rulesOf(context)
  const sum = sumOf(rules.dial, context.grid)
  return context.targets.some(
    (t) =>
      driftedValue(t, now, rules.spawn.drift) === sum && now - t.spawnedAt < t.duration,
  )
}

// The time a finished run claims on its session's standings, or null for one that claims
// none: every run but a race, and a race that did not go the distance — a drilled run its
// window shut on before the last target fell reaches `gameOver` too, holding a clock it
// never finished. Read off a finished run's context, where `runOver` above is asked about
// a press still being made.
//
// Read by the write that posts the run and by the medal it is told it took, so the two
// cannot disagree about whether it was timed. `rules` is the run's own, which the screen
// already holds; resolved here when the caller has none to hand.
export const claimedTime = (
  context: Context,
  rules: RunRules = rulesOf(context),
): number | null => {
  if (rules.scoring.measure !== 'time') return null
  const drill = rules.spawn.drill
  if (drill !== null && !drillDone(drill, context.dealt, context.targets)) return null
  return context.elapsedMs
}

// Where the dial stands once a press is over: the grid the player dialled, everywhere but
// after a hit on a dial that **scrambles** — where the hit throws every key onto a digit
// it was not showing.
// Called after the hit has been scored, streaked and checked against the bar, all of which
// are about the route the player actually took to it.
//
// Seeded on the run and the hit count the hit leaves behind, because the machine reads no
// randomness: the same run scrambles the same way every time it reaches the same hit, which
// is what lets a restored run and a test agree with what was played. `standing` is the
// survivors' numbers as they show now, which it keeps clear of, so a scramble is never a
// hit nobody dialled; `before` is the dial ahead of this press, so the key it moved never
// lands back where it started.
const settledGrid = (
  dial: DialSpec,
  dialled: Grid,
  anyHit: boolean,
  { before, standing, seed }: { before: Grid; standing: readonly number[]; seed: string },
): Grid =>
  anyHit && dial.scramble
    ? scrambleGrid(dial, dialled, standing, seeded(idSeed(seed)), before)
    : dialled

// The dial and the standing targets after the player has **shuffled** it: every key moved as a
// scramble moves it, kept clear of the numbers the targets show, and every target measured from
// where the dial now stands. Seeded on the run and the moment, as a hit's scramble is on the run
// and the hit, so the same pull is the same shuffle on a replay.
function shuffled(context: Context, now: number) {
  const rules = rulesOf(context)
  const standing = context.targets.map((t) => driftedValue(t, now, rules.spawn.drift))
  const grid = scrambleGrid(
    rules.dial,
    context.grid,
    standing,
    seeded(idSeed(`shuffle:${context.runId}:${now}`)),
  )
  return {
    grid,
    targets: context.targets.map((t) => ({
      ...t,
      refAt: now,
      refGrid: grid,
      par: computePar(rules.dial, grid, t.value),
      userSteps: 0,
    })),
  }
}

// `press` is 1 for a key changing the grid and 0 for a **drift** landing a target on the
// sum already dialled — see `TICK` — which takes it without a move being made.
function applyGrid(context: Context, newGrid: Grid, now: number, press: 0 | 1 = 1) {
  const rules = rulesOf(context)
  const newSum = sumOf(rules.dial, newGrid)
  // The number each target shows at this press — its own `value` unless the run drifts.
  const shown = (t: Target) => driftedValue(t, now, rules.spawn.drift)
  // One pass, so each target's number is read once per press.
  const matched: Target[] = []
  const remaining: Target[] = []
  // A drift landing a target (`press` 0) takes only one with clock left: a ring that has run
  // out is the expiry's to settle, however its message is still on its way.
  const takes = (t: Target) =>
    shown(t) === newSum && (press === 1 || now - t.spawnedAt < t.duration)
  for (const t of context.targets) (takes(t) ? matched : remaining).push(t)
  const anyHit = isNonEmptyArray(matched)
  const clearedBoard = anyHit && remaining.length === 0

  let rawScore = 0
  let accAdded = 0
  let spdAdded = 0
  const perTarget: {
    points: number
    progress: number
    accFactor: number
    spdFactor: number
    steps: number
    par: number
    refGrid: Grid
    value: number
    shown: number
    fresh: boolean
  }[] = []

  for (const t of matched) {
    const userSteps = t.userSteps + press
    const timeLeft = clockLeft(t, rules, now)
    const progress = t.duration > 0 ? Math.min(1, Math.max(0, timeLeft / t.duration)) : 0
    const pts = computeHitPoints({
      par: t.par,
      userSteps,
      timeLeft,
      duration: t.duration,
      weights: rules.scoring.weights,
      base: rules.scoring.base,
    })
    const acc = accuracyFactor(t.par, userSteps)
    const spd = speedFactor(timeLeft, t.duration)
    accAdded += acc
    spdAdded += spd
    rawScore += pts
    perTarget.push({
      points: pts,
      progress,
      accFactor: acc,
      spdFactor: spd,
      steps: userSteps,
      par: t.par,
      refGrid: t.refGrid,
      // The number it arrived as, not the one it was taken at: this is how the board finds
      // the card a hit belongs to — its exit and the shot's aim both match on it — and a
      // drifting card is still known by the number it arrived as.
      value: t.value,
      shown: shown(t),
      fresh: isFresh(t, now, rules.spawn.drift),
    })
  }

  const streakFacts = streakFactsOf(perTarget, rules.dial, newGrid, clearedBoard)
  const trigger = rules.scoring.streak
  const triggered = STREAK_TRIGGERED[trigger](streakFacts)
  let streak = context.streak
  let multiplier = 1
  if (trigger === 'doubled') {
    // Trainee's rule, and no streak: the board emptied is worth double, and that is all.
    multiplier = clearedBoard ? 2 : 1
  } else if (triggered) {
    streak = context.streak + 1
    multiplier = streakMultiplier(streak)
  } else if (STREAK_BROKEN[trigger](streakFacts)) {
    streak = 0
  } // a miss leaves the streak alone; only expiry clears it outright

  const addedScore = Math.round(rawScore * multiplier)

  // In a mode whose lives work that way, a hit scoring under the bar costs a life — the
  // rung's (none on Easy, loosening towards Extreme — see DIFFICULTIES) unless the mode
  // names its own, as NO SLIP does; `rules.lives.wasteful` is null in a mode where a hit
  // never costs one. Computed once here rather than re-checked below, so the hit blamed
  // for it and the decrement it causes can never name a different one. `findIndex`
  // rather than `some` because the UI needs to know *which* hit to attach the reason to,
  // not just that one did.
  const bar = rules.lives.wasteful
  const wastefulIndex = bar === null ? -1 : perTarget.findIndex((p) => p.accFactor < bar)
  const costsLife = anyHit && wastefulIndex !== -1

  const hitInfos: HitInfo[] = perTarget.map((p, i) => ({
    points: Math.round(p.points * multiplier),
    progress: p.progress,
    bonus: multiplier > 1,
    multiplier,
    accFactor: p.accFactor,
    spdFactor: p.spdFactor,
    steps: p.steps,
    par: p.par,
    refGrid: p.refGrid,
    value: p.value,
    shown: p.shown,
    costLife: costsLife && i === wastefulIndex,
  }))

  const hits = context.hits + matched.length
  // Every target in a triggering press counts: the multiplier applied to all of them,
  // and each one wears the ×N badge as it floats up.
  const strikes = context.strikes + (multiplier > 1 ? matched.length : 0)
  const score = context.score + addedScore

  const grid = settledGrid(rules.dial, newGrid, anyHit, {
    before: context.grid,
    standing: remaining.map(shown),
    seed: `scramble:${context.runId}:${hits}`,
  })

  // Surviving targets: a hit resets their reference (and par) to now — to the scrambled
  // grid where there is one, since that is where the route to them now starts; otherwise
  // this press is just one more step toward them.
  const targets = remaining.map((t) =>
    anyHit
      ? {
          ...t,
          refAt: now,
          refGrid: grid,
          par: computePar(rules.dial, grid, t.value),
          userSteps: 0,
        }
      : { ...t, userSteps: t.userSteps + press },
  )

  const newAccSum = context.accSum + accAdded
  const newSpdSum = context.spdSum + spdAdded

  // The run's high-water marks. Folded over the whole batch rather than the first
  // target in it: one press can clear two targets, and the better of the two is as
  // much the run's best as a hit taken on its own would be.
  const bestAcc = perTarget.reduce(
    (best, p) => Math.max(best, p.accFactor),
    context.bestAcc,
  )
  const bestSpd = perTarget.reduce(
    (best, p) => Math.max(best, p.spdFactor),
    context.bestSpd,
  )

  // A mode with no board keeps no best. Practice is one; a challenge is the other, and
  // its standings are the session's rather than a slot in here. Tracking one for
  // practice meant the personal-best celebration fired on the first hit of a later run
  // — those runs are short, so the stored best was low enough to clear at once.
  const stats =
    anyHit && rules.capabilities.board
      ? {
          ...context.stats,
          [context.mode]: {
            ...context.stats[context.mode],
            [rules.difficulty]: bestByScore(
              bestOn(context.stats, context.mode, rules.difficulty),
              score,
              hits,
              newAccSum,
              newSpdSum,
            ),
          },
        }
      : context.stats

  const hitBatch = anyHit
    ? { seq: context.hitBatch.seq + 1, hits: hitInfos }
    : context.hitBatch

  // One heart, or every heart left where the mode says a slip ends the run outright.
  const lifeCost = rules.lives.wastefulTakesAll ? context.lives : 1
  const newLives = costsLife ? Math.max(0, context.lives - lifeCost) : context.lives

  return {
    grid,
    targets,
    hits,
    score,
    streak,
    maxStreak: Math.max(context.maxStreak, streak),
    strikes,
    accSum: newAccSum,
    spdSum: newSpdSum,
    bestAcc,
    bestSpd,
    stats,
    hitBatch,
    lives: newLives,
  }
}

export const gameMachine = createMachine({
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- the assertion supplies XState's context/event generics
  types: {} as { context: Context; events: Event },
  id: 'game',
  initial: 'menu',
  context: {
    grid: emptyGrid(NINE_DIAL),
    hits: 0,
    score: 0,
    stats: emptyStats(),
    mode: 'accuracy' as ModeId,
    difficulty: 'hard' as Difficulty,
    playerClockMs: PLAYER_CLOCK_DEFAULT_MS,
    tutorial: false,
    lives: 3,
    streak: 0,
    maxStreak: 0,
    strikes: 0,
    accSum: 0,
    spdSum: 0,
    bestAcc: 0,
    bestSpd: 0,
    targets: [] as Target[],
    nextTargetId: 0,
    dealt: 0,
    hitBatch: { seq: 0, hits: [] as HitInfo[] },
    elapsedMs: 0,
    playingSince: null,
    pausedAt: null,
    runSeq: 0,
    runId: '',
  } satisfies Context,
  on: {
    // Settable at any time, including mid-run — a player who finds a target too quick
    // should not have to end the run to say so, and the usual moment for it is a pause,
    // with a target sitting on the board waiting for the answer.
    //
    // So the ones already in flight move onto the new clock too, keeping the share of
    // it they had left: half a ring stays half a ring, of however many seconds the
    // player just chose. `spawnedAt` is scaled along with the duration rather than left
    // where it was, because the fraction — which is what the countdown draws and what
    // the speed bonus reads — is the thing being held still, not the elapsed time.
    // Only Trainee's own clock is rewritten; Speed's ramp deals each target a timeout
    // of its own, and a target in flight there keeps the ring it started with.
    SET_PLAYER_CLOCK: {
      actions: assign(
        ({
          context,
          event,
        }: {
          context: Context
          event: Extract<Event, { type: 'SET_PLAYER_CLOCK' }>
        }) => ({
          playerClockMs: event.ms,
          targets: rulesOf(context).clock.playerSet
            ? // Measured from the moment the board stopped, not from now: the usual
              // place to move this slider is the pause screen, and a paused target's
              // clock is the one it was frozen with.
              context.targets.map((t) =>
                rescaleClock(t, event.ms, context.pausedAt ?? event.now),
              )
            : context.targets,
        }),
      ),
    },
    // Load persisted per-mode×difficulty stats on app start.
    HYDRATE_STATS: {
      actions: assign(
        ({
          context,
          event,
        }: {
          context: Context
          event: Extract<Event, { type: 'HYDRATE_STATS' }>
        }) => ({ stats: hydrateStats(context.stats, event.stats) }),
      ),
    },
  },
  states: {
    menu: {
      on: {
        // A run the app was closed on, put back where it stood — see lib/saved-run.ts.
        // It lands in `paused` rather than in `playing`: the player is arriving, not
        // mid-press, and every countdown has to stay frozen until they say go. That is
        // what `paused` already means here, so a restored run needs no state of its own.
        RESTORE: {
          target: 'paused',
          actions: assign(
            ({ event }: { event: Extract<Event, { type: 'RESTORE' }> }) => ({
              ...event.run,
              // Nothing is running yet. `hitBatch` is deliberately left alone: it
              // describes a press made before the app closed, and a restored board opens
              // with nothing floating over it.
              playingSince: null,
              // The board has been standing still since this moment, as far as the
              // targets are concerned — their clocks were laid back down against it.
              // Whatever the player spends reading the pause screen is time away, and
              // RESUME gives it back to them.
              pausedAt: event.now,
            }),
          ),
        },
        START: [
          {
            guard: ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'START' }>
            }) => opensFresh(context, event.tutorial === true),
            target: 'ready',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'START' }>
              }) => dealHeld(context, event.now, event.tutorial === true, event.runId),
            ),
          },
          {
            target: 'playing',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'START' }>
              }) => freshGame(context, event.now, event.tutorial === true, event.runId),
            ),
          },
        ],
        SET_MODE: {
          actions: assign(
            ({ event }: { event: Extract<Event, { type: 'SET_MODE' }> }) => ({
              mode: event.mode,
            }),
          ),
        },
        SET_DIFFICULTY: {
          actions: assign(
            ({ event }: { event: Extract<Event, { type: 'SET_DIFFICULTY' }> }) => ({
              difficulty: event.difficulty,
            }),
          ),
        },
      },
    },
    // A run dealt and held while its mode's **opening** plays: the board is fresh, no
    // target stands and the clock has not started. Not a pause — there is nothing to
    // resume, and the pause screen is never drawn over it.
    //
    // Only two ways out. BEGIN, sent by the screen when the scene ends or is skipped,
    // starts the clock from that moment, so the first target is dealt into a run whose
    // ring starts full. MENU, for a screen that leaves before the scene is over.
    //
    // Everything else is ignored by not being handled: a press, a tick or an expiry has no
    // run in play to land on, and the spawner deals nothing outside `playing`. EXPIRE
    // included — a session window shutting mid-scene is caught by `playing` once BEGIN
    // lands, where the strip's countdown is on screen to say why.
    ready: {
      on: {
        BEGIN: {
          target: 'playing',
          actions: assign(({ event }: { event: Extract<Event, { type: 'BEGIN' }> }) => ({
            playingSince: event.now,
          })),
        },
        // An opening may shuffle the dial before the run starts, so it begins on the digits the
        // reels stopped on. No targets stand yet, so only the keys move.
        SHUFFLE: {
          guard: ({ context }: { context: Context }) => rulesOf(context).dial.scramble,
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'SHUFFLE' }>
            }) => shuffled(context, event.now),
          ),
        },
        MENU: { target: 'menu' },
      },
    },
    playing: {
      on: {
        // The run's **session** window has shut. Straight to game over, with the clock
        // stopped exactly as the three ways in below stop it — and nothing else moved.
        //
        // **Not a life loss.** Lives, score, hits and streaks all stand where the run left
        // them, which is what lets the screen that follows say the run was *ended* rather
        // than lost, and what keeps a player who was doing well from being shown a cold
        // title for it. No guard, either: the only thing that sends this already knows the
        // run has a session and that its window has passed, and re-deciding that here
        // would mean the machine learning what a session is.
        EXPIRE: {
          target: 'gameOver',
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'EXPIRE' }>
            }) => stopClock(context, event.now),
          ),
        },
        CRASH: {
          target: 'gameOver',
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'CRASH' }>
            }) => ({ ...stopClock(context, event.now), lives: 0 }),
          ),
        },
        SHUFFLE: {
          guard: ({ context }: { context: Context }) => rulesOf(context).dial.scramble,
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'SHUFFLE' }>
            }) => shuffled(context, event.now),
          ),
        },
        PAUSE: {
          target: 'paused',
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'PAUSE' }>
            }) => pauseClock(context, event.now),
          ),
        },
        // Holding the targets area restarts without a pause in between — the same fresh
        // run the pause screen's RESTART deals. The caller submits the abandoned score
        // first, as it does there.
        // Into **ready** for a mode that opens, straight into play for every other — see
        // `dealHeld`. The same two branches START takes.
        RESTART: [
          {
            guard: ({ context }: { context: Context }) =>
              opensFresh(context, context.tutorial),
            target: 'ready',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => dealHeld(context, event.now, context.tutorial, event.runId),
            ),
          },
          {
            target: 'playing',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => freshGame(context, event.now, context.tutorial, event.runId),
            ),
          },
        ],
        // A drifting number arriving on the dialled sum is a hit like a press would be,
        // counted without a press — the target was caught where it was going. Ends the run
        // where a press would, though a hit that costs no heart rarely does.
        TICK: [
          {
            guard: ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'TICK' }>
            }) =>
              driftLanded(context, event.now) &&
              runOver(context, applyGrid(context, context.grid, event.now, 0)),
            target: 'gameOver',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'TICK' }>
              }) => ({
                ...applyGrid(context, context.grid, event.now, 0),
                ...stopClock(context, event.now),
              }),
            ),
          },
          {
            guard: ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'TICK' }>
            }) => driftLanded(context, event.now),
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'TICK' }>
              }) => applyGrid(context, context.grid, event.now, 0),
            ),
          },
        ],
        PRESS: [
          {
            guard: ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'PRESS' }>
            }) =>
              runOver(
                context,
                applyGrid(
                  context,
                  pressGrid(
                    rulesOf(context).dial,
                    context.grid,
                    event.index,
                    event.delta,
                  ),
                  event.now,
                ),
              ),
            target: 'gameOver',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'PRESS' }>
              }) => ({
                ...applyGrid(
                  context,
                  pressGrid(
                    rulesOf(context).dial,
                    context.grid,
                    event.index,
                    event.delta,
                  ),
                  event.now,
                ),
                ...stopClock(context, event.now),
              }),
            ),
          },
          {
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'PRESS' }>
              }) =>
                applyGrid(
                  context,
                  pressGrid(
                    rulesOf(context).dial,
                    context.grid,
                    event.index,
                    event.delta,
                  ),
                  event.now,
                ),
            ),
          },
        ],
        // Absolute set (swipe left → 0, swipe right → 9).
        SET_CELL: [
          {
            guard: ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'SET_CELL' }>
            }) =>
              runOver(
                context,
                applyGrid(
                  context,
                  setGrid(context.grid, event.index, event.value),
                  event.now,
                ),
              ),
            target: 'gameOver',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'SET_CELL' }>
              }) => ({
                ...applyGrid(
                  context,
                  setGrid(context.grid, event.index, event.value),
                  event.now,
                ),
                ...stopClock(context, event.now),
              }),
            ),
          },
          {
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'SET_CELL' }>
              }) =>
                applyGrid(
                  context,
                  setGrid(context.grid, event.index, event.value),
                  event.now,
                ),
            ),
          },
        ],
        TARGET_EXPIRED: [
          {
            // A mode where running out costs nothing (practice): just clear the
            // target, keep playing.
            guard: ({ context }: { context: Context }) =>
              !rulesOf(context).lives.expiryCosts,
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'TARGET_EXPIRED' }>
              }) => ({
                targets: context.targets.filter((t) => t.id !== event.id),
                streak: 0,
              }),
            ),
          },
          {
            guard: ({ context }: { context: Context }) => context.lives <= 1,
            target: 'gameOver',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'TARGET_EXPIRED' }>
              }) => ({
                targets: context.targets.filter((t) => t.id !== event.id),
                lives: 0,
                streak: 0,
                ...stopClock(context, event.now),
              }),
            ),
          },
          {
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'TARGET_EXPIRED' }>
              }) => ({
                targets: context.targets.filter((t) => t.id !== event.id),
                lives: context.lives - 1,
                streak: 0,
              }),
            ),
          },
        ],
        GLASS_TAPPED: [
          {
            guard: ({ context }: { context: Context }) =>
              rulesOf(context).lives.tapCosts && context.lives <= 1,
            target: 'gameOver',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'GLASS_TAPPED' }>
              }) => ({
                lives: 0,
                streak: 0,
                ...stopClock(context, event.now),
              }),
            ),
          },
          {
            guard: ({ context }: { context: Context }) => rulesOf(context).lives.tapCosts,
            actions: assign(({ context }: { context: Context }) => ({
              lives: context.lives - 1,
              streak: 0,
            })),
          },
        ],
        ADD_TARGET: {
          guard: ({ context }: { context: Context }) =>
            context.targets.length < rulesOf(context).spawn.maxTargets,
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'ADD_TARGET' }>
            }) => {
              const rules = rulesOf(context)
              return {
                targets: [
                  ...context.targets,
                  {
                    id: context.nextTargetId,
                    seq: context.dealt,
                    value: event.value,
                    spawnedAt: event.at,
                    duration: targetDuration(rules, context.hits, context.playerClockMs),
                    refAt: event.at,
                    refGrid: context.grid,
                    par: computePar(rules.dial, context.grid, event.value),
                    userSteps: 0,
                    drift: event.drift ?? 0,
                  },
                ],
                nextTargetId: context.nextTargetId + 1,
                dealt: context.dealt + 1,
              }
            },
          ),
        },
        // The stepper going back, or forward over ground already covered — see
        // lib/tutorial-stepper.ts for which of those it will offer.
        //
        // A whole board at once: the hit count, the grid and the target standing on it
        // move together, because any two of them apart is a board the lesson's words are
        // not true of. The grid is derived rather than remembered — see
        // lib/tutorial-board.ts.
        //
        // The target is dealt here rather than left to the spawner, which only ever deals
        // into a cleared board and so stays quiet with this one standing.
        //
        // Score, streak and the run clock are deliberately untouched. A tutorial submits
        // nothing and shows no score, so there is nothing here for a rewind to inflate,
        // and stopping the clock would be a second rule to keep in step for no gain.
        REWIND: {
          guard: ({
            context,
            event,
          }: {
            context: Context
            event: Extract<Event, { type: 'REWIND' }>
          }) =>
            context.tutorial && event.board >= 0 && event.board < TUTORIAL_TARGETS.length,
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'REWIND' }>
            }) => {
              const rules = rulesOf(context)
              const submode = TUTORIAL
              const grid = tutorialBoardEntry(event.board)
              const value = submode.script?.(event.board) ?? submode.setup?.target ?? 0
              return {
                hits: event.board,
                grid,
                targets: [
                  {
                    id: context.nextTargetId,
                    // The board the stepper went back to, counted from nought — which
                    // is what a drilled run would index by. The tutorial is the only
                    // submode a rewind reaches and it deals no drill, but the two must
                    // not be allowed to drift.
                    seq: event.board,
                    value,
                    spawnedAt: event.now,
                    // Trainee's own clock, which the tutorial never runs down —
                    // `clockLeft` reads a tutorial target as untouched. Carried anyway so
                    // the target is the same shape as every other.
                    duration: context.playerClockMs,
                    refAt: event.now,
                    refGrid: grid,
                    par: computePar(rules.dial, grid, value),
                    userSteps: 0,
                    drift: 0,
                  },
                ],
                nextTargetId: context.nextTargetId + 1,
                // Emptied, seq kept — exactly what `freshGame` does, and for the same
                // reason: the hits describe a press made before the rewind, and the seq
                // keys animations that have to keep climbing across one.
                hitBatch: { seq: context.hitBatch.seq, hits: [] as HitInfo[] },
              }
            },
          ),
        },
      },
    },
    paused: {
      on: {
        RESUME: {
          target: 'playing',
          actions: assign(
            ({
              context,
              event,
            }: {
              context: Context
              event: Extract<Event, { type: 'RESUME' }>
            }) => ({
              playingSince: event.now,
              targets: resumeClocks(context, event.now),
              pausedAt: null,
            }),
          ),
        },
        // Both ways out of a pause. HOME returns to the intro; RESTART abandons the
        // run where it stands and deals a fresh one on the same board, the way PLAY
        // AGAIN does from game over — the only difference being that the run being
        // discarded is still live. Its score is submitted by the caller before either
        // fires, so leaving early still counts for the leaderboard.
        MENU: { target: 'menu' },
        // Into **ready** for a mode that opens, straight into play for every other — see
        // `dealHeld`. The same two branches START takes.
        RESTART: [
          {
            guard: ({ context }: { context: Context }) =>
              opensFresh(context, context.tutorial),
            target: 'ready',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => dealHeld(context, event.now, context.tutorial, event.runId),
            ),
          },
          {
            target: 'playing',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => freshGame(context, event.now, context.tutorial, event.runId),
            ),
          },
        ],
        // EXPIRE is deliberately not handled here, though `playing` handles it. A paused
        // run is already not being played, and ending it from underneath would take the
        // pause screen away while the player is reading it, to tell them about a window
        // they are not currently racing. The run is already unscoreable — the server
        // refuses the write — and it ends the moment they resume, where the strip's
        // countdown is back on screen to say why.
        //
        // TARGET_EXPIRED is deliberately not handled here. A paused run has no clock
        // running — every countdown is frozen where it stood — so nothing can time out
        // while paused, and an expiry that arrives anyway is one that was already in
        // flight when the pause landed. Quietly dropping the target, as this state used
        // to, is what let a player pause a target away: it vanished and cost nothing.
        // Ignored, it keeps its sliver of clock and runs out on resume, where it counts.
      },
    },
    gameOver: {
      on: {
        MENU: { target: 'menu' },
        SET_MODE: {
          actions: assign(
            ({ event }: { event: Extract<Event, { type: 'SET_MODE' }> }) => ({
              mode: event.mode,
            }),
          ),
        },
        SET_DIFFICULTY: {
          actions: assign(
            ({ event }: { event: Extract<Event, { type: 'SET_DIFFICULTY' }> }) => ({
              difficulty: event.difficulty,
            }),
          ),
        },
        // Into **ready** for a mode that opens, straight into play for every other — see
        // `dealHeld`. The same two branches START takes.
        RESTART: [
          {
            guard: ({ context }: { context: Context }) =>
              opensFresh(context, context.tutorial),
            target: 'ready',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => dealHeld(context, event.now, context.tutorial, event.runId),
            ),
          },
          {
            target: 'playing',
            actions: assign(
              ({
                context,
                event,
              }: {
                context: Context
                event: Extract<Event, { type: 'RESTART' }>
              }) => freshGame(context, event.now, context.tutorial, event.runId),
            ),
          },
        ],
      },
    },
  },
})
