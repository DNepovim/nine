import { describe, expect, it } from 'vitest'

import { boltOf, cloudPuffs, towerPuffs } from './cloud-shape'

describe('cloudPuffs', () => {
  it('is the same cloud for the same seed and another for another', () => {
    expect(cloudPuffs(5)).toEqual(cloudPuffs(5))
    expect(cloudPuffs(5)).not.toEqual(cloudPuffs(6))
  })

  it('keeps every puff inside the cloud box', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const puff of cloudPuffs(seed)) {
        expect(puff.x - puff.r).toBeGreaterThanOrEqual(0)
        expect(puff.x + puff.r).toBeLessThanOrEqual(1)
        expect(puff.y - puff.r).toBeGreaterThanOrEqual(0)
        expect(puff.y + puff.r).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('the two shapes', () => {
  it('have a puff each to grow into', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(towerPuffs(seed)).toHaveLength(cloudPuffs(seed).length)
    }
  })
})

describe('towerPuffs', () => {
  it('keeps every puff inside the cloud box, flattened or not', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const puff of towerPuffs(seed)) {
        expect(puff.x - puff.r).toBeGreaterThanOrEqual(0)
        expect(puff.x + puff.r).toBeLessThanOrEqual(1)
        expect(puff.y - puff.r * (puff.squash ?? 1)).toBeGreaterThanOrEqual(0)
        expect(puff.y + puff.r * (puff.squash ?? 1)).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('boltOf', () => {
  it('is a main strike with its forks, each with a length to draw down', () => {
    const bolt = boltOf(3, 50, 70)
    expect(bolt.strands.length).toBeGreaterThanOrEqual(2)
    for (const strand of bolt.strands) {
      expect(strand.path.startsWith('M')).toBe(true)
      expect(strand.length).toBeGreaterThan(0)
    }
  })

  it('is the same bolt for the same seed', () => {
    expect(boltOf(9, 50, 70)).toEqual(boltOf(9, 50, 70))
  })
})
