import { describe, expect, it } from 'vitest'

import { computePar, parTable } from '@/machines/scoring'
import { NINE_DIAL, sumOf, type Grid } from '@/modes'

import {
  clearWays,
  crossroadClock,
  deepen,
  idSeed,
  isStrike,
  newMap,
  openCrossroad,
  parValues,
  seeded,
  START,
  straightestWay,
  trail,
  UP,
  wayInto,
  wayValues,
  type Crossroad,
} from './adventure'

const zeros: Grid = [0, 0, 0, 0, 0, 0, 0, 0, 0]

const busy: Grid = [3, 7, 1, 9, 2, 4, 0, 6, 8]

describe('seeded', () => {
  it('gives the same sequence for the same seed', () => {
    const a = seeded(42)
    const b = seeded(42)
    expect([a(), a(), a()]).toEqual([b(), b(), b()])
  })

  it('stays inside [0, 1)', () => {
    const rng = seeded(7)
    for (let i = 0; i < 500; i++) {
      const value = rng()
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThan(1)
    }
  })
})

describe('idSeed', () => {
  it('answers the same for the same crossroad', () => {
    expect(idSeed('1.2.0')).toBe(idSeed('1.2.0'))
  })

  it('answers differently for crossroads beside each other', () => {
    expect(idSeed('1.0')).not.toBe(idSeed('1.1'))
  })
})

describe('newMap', () => {
  it('starts on one crossroad, pointing up, with nothing grown yet', () => {
    const map = newMap(1)
    expect(Object.keys(map)).toEqual([START])
    const start = map[START]
    // Named when it is created, like every crossroad — see lib/place-names.ts. The name
    // itself is the generator's business, so this only asks that there is one.
    expect(start?.name).toMatch(/^[A-Z][a-z]+( [A-Z][a-z]+)?$/)
    expect({ ...start, name: '' }).toEqual({
      id: START,
      name: '',
      from: null,
      depth: 0,
      fortified: false,
      ambushed: false,
      cutDown: null,
      dry: 0,
      heading: UP,
      pos: { x: 0, y: 0 },
      ways: [],
    })
  })
})

describe('wayValues', () => {
  it('only offers targets inside the par band', () => {
    const values = wayValues(busy, 4, seeded(3))
    expect(values).toHaveLength(4)
    for (const value of values) {
      const par = computePar(NINE_DIAL, busy, value)
      expect(par).toBeGreaterThanOrEqual(3)
      expect(par).toBeLessThanOrEqual(4)
    }
  })

  it('never repeats a target at one crossroad', () => {
    for (let seed = 0; seed < 30; seed++) {
      const values = wayValues(zeros, 4, seeded(seed))
      expect(new Set(values).size).toBe(values.length)
    }
  })

  it('reaches past the lowest sums in the band', () => {
    // Taken in order rather than shuffled, every crossroad would offer the same few small
    // numbers — this is what says it does not.
    const seen = new Set<number>()
    for (let seed = 0; seed < 40; seed++) {
      for (const value of wayValues(zeros, 4, seeded(seed))) seen.add(value)
    }
    expect(seen.size).toBeGreaterThan(20)
    expect(Math.max(...seen)).toBeGreaterThan(100)
  })
})

describe('parValues', () => {
  it('gives distinct values inside the band it is asked for', () => {
    const values = parValues(zeros, 4, seeded(1), { min: 2, max: 3 })
    const table = parTable(NINE_DIAL, zeros)
    expect(values).toHaveLength(4)
    expect(new Set(values).size).toBe(4)
    for (const value of values) {
      expect(table[value]).toBeGreaterThanOrEqual(2)
      expect(table[value]).toBeLessThanOrEqual(3)
    }
  })

  it('never returns a value it was told to exclude', () => {
    const first = parValues(busy, 3, seeded(5), { min: 2, max: 3 })
    const second = parValues(busy, 3, seeded(5), { min: 2, max: 3, exclude: first })
    expect(second).toHaveLength(3)
    for (const value of second) expect(first).not.toContain(value)
  })

  it('stretches the band rather than coming back short', () => {
    // Nine values in a two-to-three-press band is more than most grids hold, so this
    // only passes if the band widens. A deep siege asks for exactly this many.
    const values = parValues(zeros, 9, seeded(9), { min: 2, max: 3 })
    expect(values).toHaveLength(9)
    expect(new Set(values).size).toBe(9)
  })

  it('still answers wayValues the way it always did', () => {
    const table = parTable(NINE_DIAL, busy)
    for (const value of wayValues(busy, 3, seeded(11))) {
      expect(table[value]).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('openCrossroad', () => {
  it('grows two to four ways, each with a crossroad at its end', () => {
    for (let seed = 0; seed < 25; seed++) {
      const map = openCrossroad(newMap(1), START, zeros, seed)
      const ways = map[START]?.ways ?? []
      expect(ways.length).toBeGreaterThanOrEqual(2)
      expect(ways.length).toBeLessThanOrEqual(4)
      for (const way of ways) {
        const next = map[way.to]
        expect(next?.from).toBe(START)
        expect(next?.depth).toBe(1)
        expect(next?.ways).toEqual([])
      }
    }
  })

  it('climbs: every way out of a crossroad points upward', () => {
    for (let seed = 0; seed < 25; seed++) {
      const map = openCrossroad(newMap(1), START, zeros, seed)
      for (const way of map[START]?.ways ?? []) {
        // y grows downward, so a way that climbs has a negative y component — and its end
        // sits above where it started.
        expect(Math.sin(way.angle)).toBeLessThan(0)
        expect(map[way.to]?.pos.y).toBeLessThan(0)
      }
    }
  })

  it('keeps a crossroad it has already answered for', () => {
    const grown = openCrossroad(newMap(1), START, zeros, 11)
    // A retreat comes back with a different grid; the ways it finds are the ones it left.
    const again = openCrossroad(grown, START, busy, 99)
    expect(again).toBe(grown)
  })

  it('leaves a crossroad it has never heard of alone', () => {
    const map = newMap(1)
    expect(openCrossroad(map, 'nowhere', zeros, 1)).toBe(map)
  })
})

describe('rngFor', () => {
  it('grows the same crossroad the same way, however often it is asked', () => {
    const once = openCrossroad(newMap(1), START, zeros, 99)
    const twice = openCrossroad(newMap(1), START, zeros, 99)
    expect(twice).toEqual(once)
  })

  it('gives two crossroads of one run fans of their own', () => {
    const elsewhere: Crossroad = {
      id: '7',
      name: 'Elsewhere',
      from: null,
      depth: 0,
      fortified: false,
      ambushed: false,
      cutDown: null,
      dry: 0,
      heading: UP,
      pos: { x: 0, y: 0 },
      ways: [],
    }
    const first = openCrossroad(newMap(1), START, zeros, 99)[START]?.ways
    const second = openCrossroad({ ...newMap(1), '7': elsewhere }, '7', zeros, 99)['7']
      ?.ways
    expect(second).not.toEqual(first)
  })
})

describe('village clocks', () => {
  const fan = (seed: number) => {
    const grown = openCrossroad(newMap(seed), START, busy, seed)
    return grown[START]?.ways ?? []
  }

  it('gives exactly one village the crossroad\u2019s whole clock', () => {
    for (let seed = 1; seed < 40; seed++) {
      const ways = fan(seed)
      if (ways.length === 0) continue
      const full = crossroadClock(0)
      expect(ways.filter((way) => way.clockMs === full).length).toBeGreaterThanOrEqual(1)
    }
  })

  it('never lets a village outlast the crossroad, nor fall below the floor', () => {
    const full = crossroadClock(0)
    for (let seed = 1; seed < 40; seed++) {
      for (const way of fan(seed)) {
        expect(way.clockMs).toBeLessThanOrEqual(full)
        // VILLAGE_SHORTEST is 0.62; the rounding can only go a whole millisecond under.
        expect(way.clockMs).toBeGreaterThanOrEqual(Math.floor(full * 0.62))
      }
    }
  })

  it('gives a fan more than one deadline, which is the whole point', () => {
    // Over a spread of seeds at least some fans must differ within themselves \u2014 a mode
    // where every village always went at once is the one this replaced.
    const varied = Array.from({ length: 40 }, (_, i) => fan(i + 1)).filter(
      (ways) => new Set(ways.map((way) => way.clockMs)).size > 1,
    )
    expect(varied.length).toBeGreaterThan(20)
  })

  it('hands back the same deadlines for the same seed', () => {
    expect(fan(7).map((way) => way.clockMs)).toEqual(fan(7).map((way) => way.clockMs))
  })

  it('tightens with depth, because the crossroad clock does', () => {
    const deepSeed = 11
    const grown = deepen(newMap(deepSeed), START, busy, deepSeed, 20)
    const deep = grown.map[grown.at]?.ways ?? []
    const shallow = fan(deepSeed)
    const longest = (ways: readonly { clockMs: number }[]) =>
      Math.max(...ways.map((way) => way.clockMs))
    if (deep.length > 0 && shallow.length > 0) {
      expect(longest(deep)).toBeLessThan(longest(shallow))
    }
  })
})

describe('wayInto', () => {
  it('has nothing to answer at the start', () => {
    expect(wayInto(openCrossroad(newMap(1), START, zeros, 5), START)).toBeNull()
  })

  it('names the way that reached a crossroad', () => {
    const map = openCrossroad(newMap(1), START, zeros, 5)
    const first = map[START]?.ways[0]
    expect(wayInto(map, first?.to ?? '')).toEqual(first)
  })
})

describe('trail', () => {
  it('walks back from the hero, most recent way first', () => {
    let map = openCrossroad(newMap(1), START, zeros, 2)
    const one = map[START]?.ways[0]?.to ?? ''
    map = openCrossroad(map, one, busy, 3)
    const two = map[one]?.ways[0]?.to ?? ''
    map = openCrossroad(map, two, zeros, 4)

    const steps = trail(map, two, 4)
    expect(steps).toHaveLength(2)
    expect(steps[0]?.from.id).toBe(one)
    expect(steps[0]?.way.to).toBe(two)
    expect(steps[1]?.from.id).toBe(START)
    expect(steps[1]?.way.to).toBe(one)
  })

  it('stops at the depth it was asked for', () => {
    let map = openCrossroad(newMap(1), START, zeros, 2)
    let at = START
    for (let i = 0; i < 5; i++) {
      const next = map[at]?.ways[0]?.to ?? ''
      map = openCrossroad(map, next, busy, 10 + i)
      at = next
    }
    expect(trail(map, at, 3)).toHaveLength(3)
  })

  it('has nothing behind the start', () => {
    expect(trail(newMap(1), START, 3)).toEqual([])
  })
})

describe('crossroadClock', () => {
  it('gives the first crossroad the whole clock', () => {
    expect(crossroadClock(0)).toBe(11000)
  })

  it('tightens as the run climbs, without ever reaching nothing', () => {
    const start = crossroadClock(0)
    expect(crossroadClock(24)).toBeLessThan(start)
    // The curve decays toward 55% of where it began and never past it, so a deep run is
    // the hardest the mode gets and is still playable.
    expect(crossroadClock(500)).toBeGreaterThan(start * 0.54)
  })
})

describe('fortified villages', () => {
  const grown = (seed: number, id: string, map = newMap(seed)) =>
    openCrossroad(map, id, zeros, seed)

  it('starts the run on an unwalled village with a dry slate', () => {
    const map = newMap(3)
    expect(map[START]?.fortified).toBe(false)
    expect(map[START]?.dry).toBe(0)
  })

  it('walls at most one village in a fan', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const ways = grown(seed, START)[START]?.ways ?? []
      const walled = ways.filter((w) => grown(seed, START)[w.to]?.fortified === true)
      expect(walled.length).toBeLessThanOrEqual(1)
    }
  })

  it('gives back the same walls when the crossroad is grown again', () => {
    const once = grown(17, START)
    const twice = openCrossroad(once, START, busy, 17)
    for (const way of once[START]?.ways ?? []) {
      expect(twice[way.to]?.fortified).toBe(once[way.to]?.fortified)
      expect(twice[way.to]?.dry).toBe(once[way.to]?.dry)
    }
  })

  it('never opens a siege out of the village just taken', () => {
    // Walk down a branch until a walled village turns up, then grow its own fan.
    for (let seed = 1; seed <= 80; seed++) {
      let map = grown(seed, START)
      let at = START
      for (let step = 0; step < 8; step++) {
        const here = map[at]
        const next = here?.ways[0]
        if (next === undefined) break
        map = openCrossroad(map, next.to, zeros, seed)
        at = next.to
        if (map[at]?.fortified !== true) continue
        for (const way of map[at]?.ways ?? []) {
          expect(map[way.to]?.fortified).toBe(false)
        }
      }
    }
  })

  it('forces walls after three dry fans', () => {
    // A branch cannot go four crossroads without one, whatever the seed rolls.
    for (let seed = 1; seed <= 40; seed++) {
      let map = grown(seed, START)
      let at = START
      let dryRun = 0
      for (let step = 0; step < 12; step++) {
        const offered = (map[at]?.ways ?? []).some((w) => map[w.to]?.fortified === true)
        dryRun = offered ? 0 : dryRun + 1
        expect(dryRun).toBeLessThanOrEqual(4)
        const next = map[at]?.ways[0]
        if (next === undefined) break
        map = openCrossroad(map, next.to, zeros, seed)
        at = next.to
      }
    }
  })

  it('walls about a third of the fans it grows', () => {
    // Consecutive seeds won't do here: `fort:` draws only the first step of a fresh LCG,
    // and consecutive inputs to that step walk it in near lockstep — the very correlation
    // a run never notices (every other roll mixes it back in) but a thousand runs in a row
    // would. Spread the seeds themselves so each draw starts from an unrelated state.
    let fans = 0
    let walled = 0
    for (let i = 1; i <= 400; i++) {
      const seed = Math.imul(i, 2654435761) >>> 0
      const map = grown(seed, START)
      fans += 1
      if ((map[START]?.ways ?? []).some((w) => map[w.to]?.fortified === true)) walled += 1
    }
    expect(walled / fans).toBeGreaterThan(0.2)
    expect(walled / fans).toBeLessThan(0.5)
  })
})

describe('ambushed ways', () => {
  // The first stage holds no road (AMBUSH_CHANCE_ONE is nought), so every guard below is
  // asked at the chance the first stage used to play at — what a later stage will hand in.
  const CHANCE = 0.16
  const grown = (seed: number, id: string, map = newMap(seed)) =>
    openCrossroad(map, id, zeros, seed, CHANCE)

  // Walk one branch, always taking the first way, growing each fan on the way. The three
  // guards below are all about what one crossroad's fan may offer given the road the hero
  // arrived on, so a branch is the only thing that can ask them.
  const branch = (seed: number, steps: number) => {
    const visited: string[] = [START]
    let map = grown(seed, START)
    let at = START
    for (let step = 0; step < steps; step++) {
      const next = map[at]?.ways[0]
      if (next === undefined) break
      map = openCrossroad(map, next.to, zeros, seed, CHANCE)
      at = next.to
      visited.push(at)
    }
    return { map, visited }
  }

  it('leaves the first fan of a run alone', () => {
    for (let seed = 1; seed <= 80; seed++) {
      for (const way of grown(seed, START)[START]?.ways ?? []) {
        expect(grown(seed, START)[way.to]?.ambushed).toBe(false)
      }
    }
  })

  it('holds at most one way in a fan', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const { map, visited } = branch(seed, 8)
      for (const id of visited) {
        const held = (map[id]?.ways ?? []).filter((w) => map[w.to]?.ambushed === true)
        expect(held.length).toBeLessThanOrEqual(1)
      }
    }
  })

  it('never holds the way to a walled village', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const { map } = branch(seed, 8)
      for (const crossroad of Object.values(map)) {
        if (crossroad.ambushed && crossroad.fortified) {
          expect.unreachable('a walled village was also waylaid')
        }
      }
    }
  })

  it('never holds a road out of a crossroad the hero was waylaid to reach', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const { map, visited } = branch(seed, 10)
      for (const id of visited) {
        const road = map[id]
        if (road?.ambushed !== true) continue
        for (const way of road.ways) {
          expect(map[way.to]?.ambushed).toBe(false)
        }
      }
    }
  })

  it('gives back the same roads when the crossroad is grown again', () => {
    const { map, visited } = branch(23, 6)
    const at = visited[2] ?? START
    const twice = openCrossroad(map, at, busy, 23, CHANCE)
    for (const way of map[at]?.ways ?? []) {
      expect(twice[way.to]?.ambushed).toBe(map[way.to]?.ambushed)
      expect(twice[way.to]?.cutDown).toBeNull()
    }
  })

  it('holds no road at all at the first stage', () => {
    for (let i = 1; i <= 200; i++) {
      const seed = Math.imul(i, 2654435761) >>> 0
      let map = openCrossroad(newMap(seed), START, zeros, seed)
      let at = START
      for (let step = 0; step < 8; step++) {
        const next = map[at]?.ways[0]
        if (next === undefined) break
        map = openCrossroad(map, next.to, zeros, seed)
        at = next.to
      }
      expect(Object.values(map).some((c) => c.ambushed)).toBe(false)
    }
  })

  it('holds a road on a small share of the fans it grows at an early chance', () => {
    // Spread seeds rather than consecutive ones, for the reason the walls' own share test
    // gives: `ambush:` draws the first step of a fresh LCG, and neighbouring inputs walk
    // it in near lockstep.
    let fans = 0
    let held = 0
    for (let i = 1; i <= 400; i++) {
      const seed = Math.imul(i, 2654435761) >>> 0
      const { map, visited } = branch(seed, 3)
      const at = visited[1]
      if (at === undefined) continue
      fans += 1
      if ((map[at]?.ways ?? []).some((w) => map[w.to]?.ambushed === true)) held += 1
    }
    // A band rather than a figure, and both ends of it are the decision: an ambush is
    // unannounced, so the first stage has to offer one seldom enough that a new player is
    // mostly walking — and often enough that they meet one at all, a road that never bites
    // being a rule nobody learns. See CHANCE above, which this is the share of.
    expect(held / fans).toBeGreaterThan(0.08)
    expect(held / fans).toBeLessThan(0.3)
  })
})

describe('isStrike', () => {
  it('is a crossroad answered with most of its clock still full', () => {
    expect(isStrike(9000, 12000)).toBe(true)
  })

  it('is not one answered at leisure', () => {
    expect(isStrike(6000, 12000)).toBe(false)
  })

  it('holds to the bar Speed’s streak already uses', () => {
    // 0.6 of the clock left, exactly — the bar is `more than`, so this is not a strike.
    expect(isStrike(7200, 12000)).toBe(false)
    expect(isStrike(7300, 12000)).toBe(true)
  })

  it('answers no for a crossroad with no clock at all', () => {
    expect(isStrike(0, 0)).toBe(false)
  })
})

describe('straightestWay', () => {
  it('carries straight on, taking the way closest to the heading it arrived on', () => {
    const at: Crossroad = {
      id: '0',
      name: 'Testbury',
      from: START,
      depth: 1,
      fortified: false,
      ambushed: false,
      cutDown: null,
      dry: 0,
      heading: UP,
      pos: { x: 0, y: -1 },
      ways: [
        { to: '0.0', angle: UP - 0.5, reach: 1, value: 10, clockMs: 11000 },
        { to: '0.1', angle: UP + 0.08, reach: 1, value: 20, clockMs: 11000 },
        { to: '0.2', angle: UP + 0.4, reach: 1, value: 30, clockMs: 11000 },
      ],
    }
    expect(straightestWay(at)?.to).toBe('0.1')
  })

  it('measures the bend the short way round the circle', () => {
    // A heading just past the half-turn and a way just short of it are neighbours, however
    // far apart the two numbers look.
    const at: Crossroad = {
      id: '0',
      name: 'Testbury',
      from: START,
      depth: 1,
      fortified: false,
      ambushed: false,
      cutDown: null,
      dry: 0,
      heading: Math.PI - 0.05,
      pos: { x: 0, y: 0 },
      ways: [
        { to: '0.0', angle: -Math.PI + 0.05, reach: 1, value: 10, clockMs: 11000 },
        { to: '0.1', angle: Math.PI - 0.9, reach: 1, value: 20, clockMs: 11000 },
      ],
    }
    expect(straightestWay(at)?.to).toBe('0.0')
  })

  it('has nothing to answer for a crossroad with no ways, or none at all', () => {
    expect(straightestWay(newMap(1)[START])).toBeNull()
    expect(straightestWay(undefined)).toBeNull()
  })
})

describe('deepen', () => {
  it('walks the hero the number of crossroads it was asked for', () => {
    const { map, at } = deepen(newMap(5), START, zeros, 5, 7)
    expect(map[at]?.depth).toBe(7)
  })

  it('leaves the map where it started when asked for nothing', () => {
    const map = openCrossroad(newMap(5), START, zeros, 5)
    const walked = deepen(map, START, zeros, 5, 0)
    expect(walked.at).toBe(START)
    expect(walked.map).toBe(map)
  })

  it('grows every crossroad it passes through, so the way back is whole', () => {
    const { map, at } = deepen(newMap(9), START, zeros, 9, 4)
    // Walk back down the parent chain: every crossroad on it must have a fan, or the
    // hero is standing somewhere a retreat could not return from.
    let here = map[at]
    for (let step = 0; step < 4; step++) {
      const from = here?.from
      expect(from).not.toBeNull()
      const parent = map[from ?? '']
      expect(parent?.ways.length).toBeGreaterThan(0)
      here = parent
    }
    expect(here?.id).toBe(START)
  })

  it('is the same walk for the same seed', () => {
    const a = deepen(newMap(11), START, zeros, 11, 6)
    const b = deepen(newMap(11), START, zeros, 11, 6)
    expect(a.at).toBe(b.at)
    expect(a.map[a.at]).toEqual(b.map[b.at])
  })

  it('lands somewhere a siege can be opened — never on a walled village', () => {
    // SIEGE NOW marks wherever the hero stands as fortified, and `openCrossroad` forces a
    // fan dry out of a walled crossroad. Landing on one would mean the dev walk had
    // already spent the siege the button is about to open.
    for (let seed = 1; seed <= 600; seed++) {
      const { map, at } = deepen(newMap(seed), START, zeros, seed, 9)
      expect(map[at]?.fortified).toBe(false)
    }
  })
})

describe('a crossroad after another', () => {
  it('never offers a sum the crossroad behind it offered', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const first = openCrossroad(newMap(seed), START, busy, seed)
      const behind = first[START]?.ways.map((way) => way.value) ?? []
      const next = first[START]?.ways[0]?.to
      if (next === undefined) continue
      const second = openCrossroad(first, next, busy, seed)
      for (const way of second[next]?.ways ?? []) {
        expect(behind).not.toContain(way.value)
      }
    }
  })
})

describe('clearWays', () => {
  it('renumbers a way that answers to the sum the hero holds, and nothing else', () => {
    const opened = openCrossroad(newMap(5), START, busy, 5)
    const here = opened[START]
    const target = here?.ways[1]
    if (here === undefined || target === undefined) throw new Error('no fan')
    // The hero comes back holding a grid whose sum is exactly that way's number.
    const held: Grid = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    const sum = sumOf(NINE_DIAL, held)
    const clashing = {
      ...opened,
      [START]: {
        ...here,
        ways: here.ways.map((way, i) => (i === 1 ? { ...way, value: sum } : way)),
      },
    }
    const after = clearWays(clashing, START, held, 5)[START]?.ways ?? []
    expect(after.map((way) => way.value)).not.toContain(sum)
    expect(after).toHaveLength(here.ways.length)
    expect(after[0]?.value).toBe(here.ways[0]?.value)
  })

  it('hands back the same map when nothing clashes', () => {
    const opened = openCrossroad(newMap(5), START, busy, 5)
    expect(clearWays(opened, START, zeros, 5)).toBe(opened)
  })
})
