// Where HOME leads after a run dealt from a challenge's page in admin.
//
// PLAY on that page takes admin down to deal the run, and the person who pressed it was in
// the middle of looking at that challenge — so the way home from its run is back onto its
// page, the one level they left, rather than all the way out to the intro.
//
// `from` is the challenge the run was dealt from, null for a run dealt anywhere else.
// `mode` is the run's own mode as it reaches the intro. The two have to agree: a run that
// has since moved to another board — the dare on game over, the step-up offer — is not the
// run admin dealt, and its way home is the intro's. PLAY AGAIN keeps the mode, and so keeps
// the way back, the same way it keeps the run's session.
//
// Answers the challenge whose page to reopen, or null for the intro.
export function challengeReturnOf(from: string | null, mode: string): string | null {
  return from !== null && from === mode ? from : null
}
