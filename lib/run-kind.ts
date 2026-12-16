import { isOneOf } from 'narrowland'

import { isChallenge, SCORED_MODES, type ModeId } from '@/modes'

// What kind of run an analytics event is about, so "how many runs" can be asked of the
// runs that count. Only `board` and `session` are the ones the totals hold — a
// `practice` run (Trainee) and the `tutorial` are real runs that were played, and
// `run_finished` still carries them, but they are neither a board's nor a session's.
// See `runKindOf` in lib/run-totals.ts, which makes the same cut for the server.
export type RunKind = 'board' | 'session' | 'practice' | 'tutorial'

export function analyticsKindOf(mode: ModeId, tutorial: boolean): RunKind {
  if (tutorial) return 'tutorial'
  if (isOneOf(mode, SCORED_MODES)) return 'board'
  return isChallenge(mode) ? 'session' : 'practice'
}
