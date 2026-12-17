import { seeded, type Rng } from '@/lib/rng'

// The shapes a cloud target is drawn from, as pure functions of a seed, so one target is the same
// cloud on every render and no two targets are alike.

// One puff of a cloud: its centre and radius, as parts of the cloud's side.
// `squash` flattens it, as a part of its height against its width, for the slab of an anvil.
export type Puff = { x: number; y: number; r: number; squash?: number }

const between = (rng: Rng, low: number, high: number): number =>
  low + rng() * (high - low)

// A cloud, a **cumulus**: a heap of larger puffs with the biggest near the middle, on a
// flat-bottomed row, and two small ones where it frays. The row is what gives it a belly; the heap
// is what gives it folds.
//
// Ten puffs, in the order `towerPuffs` lays its own — the heap, the row, the edges — so puff by
// puff one cloud can grow into the other.
export function cloudPuffs(seed: number): readonly Puff[] {
  const rng = seeded(seed)
  const heap: Puff[] = []
  for (let i = 0; i < 4; i++) {
    const across = i / 3
    // Taller towards the middle, so the top is a hump rather than a plateau.
    const middle = 1 - Math.abs(across - 0.5) * 2
    heap.push({
      x: 0.28 + across * 0.44 + between(rng, -0.03, 0.03),
      y: 0.52 - middle * 0.1 + between(rng, -0.02, 0.02),
      r: 0.13 + middle * 0.08 + between(rng, 0, 0.03),
    })
  }
  const row: Puff[] = []
  for (let i = 0; i < 4; i++) {
    row.push({
      x: 0.2 + (i / 3) * 0.6 + between(rng, -0.02, 0.02),
      y: between(rng, 0.62, 0.68),
      r: between(rng, 0.12, 0.15),
    })
  }
  const edges = [0.12, 0.88].map((x): Puff => ({
    x,
    y: between(rng, 0.6, 0.66),
    r: between(rng, 0.06, 0.09),
  }))
  return [...heap, ...row, ...edges]
}

// A storm cloud, a **cumulonimbus**: a tall dark column that has climbed until it hit the top of the
// sky and spread there, the flat slab of its anvil wider than the tower under it, with a ragged
// base. What a cumulus grows into as its ring runs down, puff for puff: the heap spreads into the
// anvil, the row climbs into the column, the edges become the base's two shoulders.
export function towerPuffs(seed: number): readonly Puff[] {
  const rng = seeded(seed + 101)
  const anvil: Puff[] = []
  for (let i = 0; i < 5; i++) {
    anvil.push({
      x: 0.2 + (i / 4) * 0.6 + between(rng, -0.015, 0.015),
      y: 0.2 + between(rng, -0.01, 0.015),
      r: 0.12 + between(rng, 0, 0.02),
      squash: 0.62,
    })
  }
  const column = (
    [
      [0.34, 0.18],
      [0.5, 0.16],
      [0.64, 0.13],
    ] as const
  ).map(([y, r]): Puff => ({
    x: 0.5 + between(rng, -0.03, 0.03),
    y,
    r: r + between(rng, 0, 0.015),
  }))
  const base = [0.36, 0.64].map((x): Puff => ({
    x,
    y: 0.7 + between(rng, -0.02, 0.02),
    r: between(rng, 0.07, 0.1),
  }))
  const [lobe] = anvil.slice(4)
  return [...anvil.slice(0, 4), ...column, ...(lobe === undefined ? [] : [lobe]), ...base]
}

// A bolt of lightning: the strike itself and the forks off it, as SVG paths, with how long each
// is for drawing it down.
export type Bolt = {
  strands: readonly { path: string; length: number }[]
}

type Point = { x: number; y: number }

// A line from one point to another, broken at its middle and pushed sideways by a random amount,
// and each half broken again with less — the way a real bolt kinks at every scale.
function jag(rng: Rng, from: Point, to: Point, spread: number, depth: number): Point[] {
  if (depth === 0) return [from, to]
  const middle = {
    x: (from.x + to.x) / 2 + between(rng, -spread, spread),
    y: (from.y + to.y) / 2,
  }
  const first = jag(rng, from, middle, spread / 2, depth - 1)
  const second = jag(rng, middle, to, spread / 2, depth - 1)
  return [...first, ...second.slice(1)]
}

const lengthOf = (points: readonly Point[]): number =>
  points.reduce((sum, point, index) => {
    const before = points[index - 1]
    return before === undefined
      ? sum
      : sum + Math.hypot(point.x - before.x, point.y - before.y)
  }, 0)

const pathOf = (points: readonly Point[]): string =>
  points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`)
    .join(' ')

// A bolt from the top of a `width` × `height` box to near its bottom, with a fork or two off the
// upper half. Every fork leans away from where the main strike is going.
export function boltOf(seed: number, width: number, height: number): Bolt {
  const rng = seeded(seed)
  const start = { x: width * between(rng, 0.42, 0.58), y: 0 }
  const end = { x: width * between(rng, 0.3, 0.7), y: height }
  const main = jag(rng, start, end, width * 0.3, 4)
  const strands = [main]
  const forks = 1 + Math.floor(rng() * 2)
  for (let i = 0; i < forks; i++) {
    const at = main[Math.floor(main.length * between(rng, 0.2, 0.55))]
    if (at === undefined) continue
    const lean = rng() < 0.5 ? -1 : 1
    const tip = {
      x: Math.min(width, Math.max(0, at.x + lean * width * between(rng, 0.25, 0.45))),
      y: Math.min(height, at.y + height * between(rng, 0.2, 0.35)),
    }
    strands.push(jag(rng, at, tip, width * 0.14, 3))
  }
  return {
    strands: strands.map((points) => ({
      path: pathOf(points),
      length: lengthOf(points),
    })),
  }
}
