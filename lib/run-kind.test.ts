import { describe, expect, it } from 'vitest'

import { analyticsKindOf } from '@/lib/run-kind'

describe('analyticsKindOf', () => {
  it('calls Trainee practice and the tutorial its own kind', () => {
    expect(analyticsKindOf('trainee', false)).toBe('practice')
    expect(analyticsKindOf('trainee', true)).toBe('tutorial')
  })

  it('counts a scored mode as a board run', () => {
    expect(analyticsKindOf('accuracy', false)).toBe('board')
  })
})
