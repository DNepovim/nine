import { isNonEmptyArray } from 'narrowland'
import { useCallback, useEffect } from 'react'
import { AppState } from 'react-native'

import { useLocalScores } from '@/hooks/use-local-scores'
import { useOnline } from '@/hooks/use-online'
import { refreshOpenSessions } from '@/hooks/use-open-sessions'
import { announceBoardsMoved } from '@/lib/board-live'
import { isOnline } from '@/lib/connectivity'
import { pendingOf } from '@/lib/local-scores'
import { flushRunTotals } from '@/lib/run-submission'
import { flushPendingScores, submitScore } from '@/lib/score-submission'
import { type Difficulty, type ModeId } from '@/modes'

// How often a stranded queue tries again while the connection is down. Each attempt is
// also the probe that notices the connection came back, so it is slow enough to cost
// nothing and quick enough that a player rarely sees a stale board.
const RETRY_MS = 30_000

export function useScoreSubmission(
  userId: string | null,
  nickname: string | null,
  isReady: boolean,
) {
  const online = useOnline()
  const hasPending = isNonEmptyArray(pendingOf(useLocalScores()))

  // The run counters, on the same reasoning as the scores below: a run played offline is
  // still a run the player played, and the connection coming back is what makes it worth
  // sending. No nickname needed, though — a counter is not a board row — so this is the
  // one flush that runs for a player who has never named themselves.
  useEffect(() => {
    if (!isReady || userId === null) return
    void flushRunTotals(userId)
    // A phone that regained signal while backgrounded has nothing else to announce it.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushRunTotals(userId)
    })
    return () => {
      subscription.remove()
    }
  }, [isReady, userId, online])

  // Publishing is possible the moment there is a nickname, and the queue is drained
  // then and there — that first flush is what moves a player's local records onto the
  // server and clears them off the device. After that the same effect covers the other
  // way records pile up: a run played offline, retried until the connection returns.
  useEffect(() => {
    if (!isReady || userId === null || nickname === null || !hasPending) return

    const flush = () => {
      void flushPendingScores(userId, nickname)
    }
    flush()

    // Online and still holding records means the server refused them, not that the
    // line is down — retrying on a timer would only repeat the refusal.
    if (online) return

    const timer = setInterval(flush, RETRY_MS)
    // A phone that regained signal while backgrounded has nothing else to announce it.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') flush()
    })
    return () => {
      clearInterval(timer)
      subscription.remove()
    }
  }, [isReady, userId, nickname, hasPending, online])

  const submit = useCallback(
    (
      mode: ModeId,
      difficulty: Difficulty,
      score: number,
      hits: number,
      // Which session the run belonged to, or null for an ordinary one. Defaulted so
      // the three board call sites stay as they are.
      sessionId: string | null = null,
      // How long the run took. Handed over whatever the mode is — `submitScore` keeps
      // it only where the measure is the clock. Undefined on the mid-run record post,
      // which has nothing to say about a finished run's time because the run is not
      // finished.
      elapsedMs?: number,
    ): Promise<void> =>
      // Handed back so a caller that draws the standings can read them again once the
      // write has landed — see the session board at game over. A session run also moves
      // the leader the intro's card prints, so that read is thrown away too: otherwise a
      // new best reached the card only on the next launch.
      submitScore(
        userId,
        nickname,
        mode,
        difficulty,
        score,
        hits,
        sessionId,
        elapsedMs,
      ).then(() => {
        if (sessionId !== null) refreshOpenSessions()
        // The boards hear about a score from Realtime, which is a connection that can be
        // down, late or not yet subscribed — and the intro then shows the best from before
        // the run until something else moves. The write has landed here, so say so directly.
        if (isOnline()) announceBoardsMoved()
      }),
    [userId, nickname],
  )

  return { submit }
}
