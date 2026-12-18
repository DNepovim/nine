import { describe, expect, it } from 'vitest'

import { nicknameFor } from '@/lib/cached-nickname'

const cached = { userId: 'u1', nickname: 'Dom' }

describe('nicknameFor', () => {
  it('trusts the server when it answered, even with no name', () => {
    expect(nicknameFor({ answered: true, nickname: null }, cached, 'u1')).toBeNull()
    expect(nicknameFor({ answered: true, nickname: 'New' }, cached, 'u1')).toBe('New')
  })
  it('falls back to the cache when the server could not be asked', () => {
    expect(nicknameFor({ answered: false, nickname: null }, cached, 'u1')).toBe('Dom')
  })
  it('never lends another profile its name', () => {
    expect(nicknameFor({ answered: false, nickname: null }, cached, 'u2')).toBeNull()
    expect(nicknameFor({ answered: false, nickname: null }, null, 'u1')).toBeNull()
  })
})
