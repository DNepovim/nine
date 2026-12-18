import { msg } from '@lingui/core/macro'

import { targetRules } from '@/modes/rules'
import { defineMode } from '@/modes/types'

// Practice. No lives, no rung to pick, and the one clock in the app that is not part of
// the test — Trainee is where the weights get learned, and a route worked out with time
// to spare teaches more than one found in a hurry.
export const TRAINEE = defineMode({
  id: 'trainee',
  label: msg`TRAINEE`,
  code: msg`TRN`,
  description: msg`No lives, no rush.`,
  // Two shades of one blue, where every other mode's pair is a step along the spectrum.
  // Trainee used to end on the violet accuracy starts from, which is what made practice
  // read as half an accuracy run — the one mode whose own colour was borrowed from the
  // mode after it. So the second shade is `APP_BLUE` taken most of the way to the navy the pair
  // below is already built on: a colour the app owns rather than a new hue, and far
  // enough down to still read as a gradient on the focused pill.
  //
  // It is the one mode that does not hand its end stop to the next one — accuracy still
  // chains into speed and speed into adventure. `rules.test.ts` holds both halves of that.
  gradient: ['#4C7EFF', '#1F3F9A'],
  darkGradient: ['#1A3A9C', '#081438'],
  // Nothing is fired. Practice's streak is the legacy board-clear rule rather than a
  // chain of decisions, and the sum's answering ring is the whole event there.
  shot: null,
  window: null,
  engine: 'targets',
  rules: targetRules({
    // Pinned to Easy and so showing no difficulty row: a mode with no lives and a clock
    // the player sets has nothing left for a rung to tighten.
    fixedDifficulty: 'easy',
    clock: {
      // Double Accuracy's. At the Easy pace it always runs at, that is a little over a
      // minute on each target.
      base: 44000,
      // Settable from the pause screen — the one place where the clock is the player's
      // to choose rather than the thing being tested.
      playerSet: true,
    },
    spawn: {
      // The gap follows the clock, being a third of it — up to a point. At this length a
      // third would be twenty seconds of empty board while the player sits on a route
      // they worked out in five, so the gap holds here instead: the long ring buys time
      // on the target, and the board stays as busy as any other mode's.
      //
      // Seven seconds is exactly a third of twenty-one, so the two rules meet rather
      // than step — under a 21-second clock the gap is still a third of it, over one it
      // holds here.
      cap: 7000,
    },
    // Two thirds on the route, which is what practice is for. No headline to go with
    // it: nothing reports a factor here, because both screens that show one are behind
    // `scored` and this mode keeps no board.
    scoring: { weights: { acc: 2 / 3, spd: 1 / 3 } },
    // No life is ever lost, so nothing ends a practice run but the player.
    lives: { count: Number.POSITIVE_INFINITY, expiryCostsLife: false },
    // Unscored, so no leaderboard, no rank, no medal and no personal best — and it
    // teaches, so it gets the stat block, the coach and the hints on the keys.
    capabilities: { board: false, scored: false, coached: true, keyHints: true },
  }),
})
