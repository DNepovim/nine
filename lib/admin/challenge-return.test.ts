import { describe, expect, it } from 'vitest'

import { challengeReturnOf } from '@/lib/admin/challenge-return'

describe('challengeReturnOf', () => {
  it('reopens the page of the challenge admin dealt the run from', () => {
    expect(challengeReturnOf('drift', 'drift')).toBe('drift')
  })

  it('leads to the intro after a run dealt anywhere else', () => {
    expect(challengeReturnOf(null, 'drift')).toBeNull()
    expect(challengeReturnOf(null, 'accuracy')).toBeNull()
  })

  it('leads to the intro once the run has moved to another board', () => {
    expect(challengeReturnOf('drift', 'accuracy')).toBeNull()
  })
})
