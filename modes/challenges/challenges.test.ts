import { msg } from '@lingui/core/macro'
import { describe, expect, it } from 'vitest'

import { DOS_BLUE } from '@/constants/colors'
import { parTable } from '@/machines/scoring'
import { ACCURACY } from '@/modes/definitions/accuracy'
import { SPEED } from '@/modes/definitions/speed'
import { defineDial, emptyGrid, NINE_DIAL } from '@/modes/dial'
import { DIFFICULTY_ORDER } from '@/modes/difficulty'
import {
  allModes,
  measureOf,
  openingOf,
  rulesFor,
  runRules,
  schemeOf,
  targetFormOf,
} from '@/modes/registry'
import { rampedTimeout, resolveRules, spawnInterval } from '@/modes/rules'

import { CHALLENGES } from './catalog'
import { challengeId, defineChallenge, isOpenMode } from './define'
import {
  BLACK_PAIR,
  challengeDarkGradient,
  challengeGradient,
  MONITOR_PAIR,
  STORM_PAIR,
} from './palette'

const DAY = 24 * 3600_000
const OPENS = Date.UTC(2027, 0, 1)

// A challenge bending every group a challenge may bend, which is the shape the catalog's
// own entry has and the thing a new one is copied from.
const EVERYTHING = defineChallenge({
  slug: 'everything',
  label: msg`EVERYTHING`,
  description: msg`One of each.`,
  base: SPEED,
  from: OPENS,
  until: OPENS + DAY,
  rules: {
    dial: defineDial({ id: 'two-by-four', rows: 2, cols: 4, digits: 6 }),
    fixedDifficulty: 'extreme',
    clock: { base: 9000, ramps: 'spawn', playerSet: true, countsDown: false },
    spawn: {
      share: 0.5,
      cap: 4000,
      maxTargets: 6,
      cadence: false,
      reach: 40,
      glimpse: 250,
      drift: 750,
    },
    scoring: { weights: { acc: 1, spd: 0 }, base: 250, streak: 'clear', headline: 'acc' },
    lives: { count: 1, wastefulCostsLife: true, expiryCostsLife: false },
    capabilities: { scored: false, coached: true, keyHints: true },
  },
})

describe('defineChallenge', () => {
  it('namespaces the id so it can never collide with a permanent mode', () => {
    expect(EVERYTHING.id).toBe(challengeId('everything'))
    expect(EVERYTHING.id.startsWith('challenge/')).toBe(true)
  })

  it('borrows the base mode’s shot unless the spec names its own', () => {
    expect(EVERYTHING.shot).toBe(SPEED.shot)
  })

  it('takes a colour of its own rather than the base mode’s', () => {
    // This is the behaviour that replaced colour inheritance, and the reason it had to:
    // a challenge built on SPEED came out wearing Speed's exact pair, so the one thing
    // on the intro that is only there today was the hardest thing on it to tell from a
    // permanent mode.
    expect(EVERYTHING.gradient).not.toEqual(SPEED.gradient)
    expect(EVERYTHING.darkGradient).not.toEqual(SPEED.darkGradient)
    expect(EVERYTHING.gradient).toEqual(challengeGradient(0))
    expect(EVERYTHING.darkGradient).toEqual(challengeDarkGradient(0))
  })

  it('still lets a spec name its own pair', () => {
    const painted = defineChallenge({
      slug: 'painted',
      label: msg`PAINTED`,
      description: msg`Picks its own.`,
      base: SPEED,
      from: OPENS,
      until: OPENS + DAY,
      gradient: ['#111111', '#222222'],
      darkGradient: ['#333333', '#444444'],
    })
    expect(painted.gradient).toEqual(['#111111', '#222222'])
    expect(painted.darkGradient).toEqual(['#333333', '#444444'])
  })

  it('carries every rule the patch names through to a resolved run', () => {
    if (EVERYTHING.engine !== 'targets') throw new Error('a challenge runs on targets')
    // The rung the challenge fixes, not the one handed in — which is the whole point of
    // a mode being allowed to pin one.
    const rules = resolveRules(EVERYTHING.rules, EVERYTHING.id, 'easy')
    expect(rules.difficulty).toBe('extreme')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.dial.rows).toBe(2)
    expect(rules.dial.cols).toBe(4)
    expect(rules.dial.digits).toBe(6)
    // Two rows of four, weighted row × column: 1 2 3 4 / 2 4 6 8, each key to five.
    expect(rules.dial.maxSum).toBe(5 * 30)
    // 9000 × Extreme's 0.5.
    expect(rules.clock.base).toBe(4500)
    expect(rules.clock.ramps).toBe('spawn')
    expect(rules.clock.playerSet).toBe(true)
    expect(rules.clock.countsDown).toBe(false)
    expect(rules.spawn).toEqual({
      share: 0.5,
      cap: 4000,
      maxTargets: 6,
      cadence: false,
      reach: 40,
      // Not in the patch, so the base's own answer: this challenge rolls its targets
      // like every mode but a drilled one.
      drill: null,
      glimpse: 250,
      drift: 750,
    })
    expect(rules.scoring.base).toBe(250)
    expect(rules.scoring.streak).toBe('clear')
    expect(rules.lives.count).toBe(1)
    expect(rules.lives.wasteful).toBeCloseTo(0.15)
    expect(rules.lives.expiryCosts).toBe(false)
    expect(rules.capabilities).toEqual({
      // `board` is not in the patch above and never can be — `defineChallenge` forces
      // it off after the merge, whatever the spec says.
      board: false,
      scored: false,
      coached: true,
      keyHints: true,
    })
  })

  it('leaves everything the patch is silent about as the base mode had it', () => {
    const bare = defineChallenge({
      slug: 'bare',
      label: msg`BARE`,
      description: msg`Nothing changed.`,
      base: SPEED,
      from: OPENS,
      until: OPENS + DAY,
    })
    if (bare.engine !== 'targets') throw new Error('a challenge runs on targets')
    const asSpeed = rulesFor('speed', 'hard')
    const asChallenge = resolveRules(bare.rules, 'speed', 'hard')
    if (asSpeed === null) throw new Error('speed resolves')

    // Three fields a bare challenge does not inherit, and nothing else. Each is deliberate
    // and each is written down in `define.ts`:
    //
    //   **board** — forced off. Its standings belong to the session it was aired in.
    //   **weights** and **streak** — Accuracy's, whichever mode it was built from.
    //   **wasteful** — off. A day to work out a strange dial is not a day to be fined for
    //   not already knowing it.
    //
    // The assertion is written as "put those back and it is the base mode", which
    // is what makes it fail if a fourth ever joins them quietly.
    expect(asSpeed.capabilities.board).toBe(true)
    expect(asChallenge.capabilities.board).toBe(false)
    expect(asChallenge.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(asChallenge.scoring.streak).toBe('optimal')
    expect(asChallenge.lives.wasteful).toBeNull()

    expect({
      ...asChallenge,
      capabilities: { ...asChallenge.capabilities, board: true },
      scoring: {
        ...asChallenge.scoring,
        weights: asSpeed.scoring.weights,
        headline: asSpeed.scoring.headline,
        streak: asSpeed.scoring.streak,
      },
      lives: { ...asChallenge.lives, wasteful: asSpeed.lives.wasteful },
    }).toEqual(asSpeed)
  })

  it('is open inside its window and closed either side of it', () => {
    expect(isOpenMode(EVERYTHING, OPENS - 1)).toBe(false)
    expect(isOpenMode(EVERYTHING, OPENS)).toBe(true)
    expect(isOpenMode(EVERYTHING, OPENS + DAY - 1)).toBe(true)
    expect(isOpenMode(EVERYTHING, OPENS + DAY)).toBe(false)
  })
})

describe('the catalog', () => {
  it('gives every challenge a window and a namespaced id', () => {
    for (const mode of CHALLENGES) {
      expect(mode.window, mode.id).not.toBeNull()
      expect(mode.id.startsWith('challenge/'), mode.id).toBe(true)
      expect((mode.window?.until ?? 0) > (mode.window?.from ?? 0), mode.id).toBe(true)
    }
  })

  it('names each one once, so a stored run can only mean one thing', () => {
    const ids = CHALLENGES.map((mode) => mode.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps every one on the game machine’s engine', () => {
    for (const mode of CHALLENGES) expect(mode.engine, mode.id).toBe('targets')
  })

  // The spawner draws from the whole of `0 … maxSum` and never asks whether the dial can
  // land on what it rolled — see `fullRange` in lib/target-value.ts. So a dial whose
  // weights share a factor spawns targets nobody can hit: four keys worth 3, 6, 9 and 12
  // reach only every third number, and two targets in three would be impossible.
  //
  // A property over the catalog rather than a figure for one entry, because it is the
  // rule a new challenge has to be designed against rather than a fact about this one.
  it('gives every challenge a dial that reaches every target it can spawn', () => {
    for (const mode of CHALLENGES) {
      if (mode.engine !== 'targets') throw new Error('a challenge runs on targets')
      const { dial } = resolveRules(mode.rules, mode.id, 'easy')
      const table = parTable(dial, emptyGrid(dial))
      const missed = []
      for (let target = 1; target <= dial.maxSum; target++) {
        if (!Number.isFinite(table[target] ?? Infinity)) missed.push(target)
      }
      expect(
        missed,
        `${mode.id} cannot reach ${missed.length} of its own targets`,
      ).toEqual([])
    }
  })

  // A challenge is one board for one day, so it pins its own rung and the intro shows no
  // difficulty row for it. The rung has to hold against whatever the screen hands in —
  // a stored difficulty from the last mode the player was on is exactly what arrives.
  it('pins every challenge to one rung, whatever difficulty is handed in', () => {
    for (const mode of CHALLENGES) {
      if (mode.engine !== 'targets') throw new Error('a challenge runs on targets')
      expect(mode.rules.fixedDifficulty, mode.id).not.toBeNull()
      const rungs = DIFFICULTY_ORDER.map((asked) =>
        resolveRules(mode.rules, mode.id, asked),
      )
      for (const rules of rungs) {
        expect(rules.difficulty, mode.id).toBe(mode.rules.fixedDifficulty)
        expect(rules.usesDifficulty, mode.id).toBe(false)
      }
      // And so the clock is one figure too, not three.
      expect(new Set(rungs.map((rules) => rules.clock.base)).size, mode.id).toBe(1)
    }
  })
})

describe('FOUR KEYS', () => {
  const FOUR_KEYS = CHALLENGES.find((mode) => mode.id === challengeId('four-keys'))

  it('gives a target 6750 ms — 9000 before the rung, halved from the 18 000 it opened at', () => {
    if (FOUR_KEYS?.engine !== 'targets') throw new Error('four keys runs on targets')
    const rules = resolveRules(FOUR_KEYS.rules, FOUR_KEYS.id, 'easy')
    // 9000 × Hard's 0.75. The figure in the catalog is the one before the scale, which
    // is the easy thing to misread when changing it.
    expect(rules.clock.base).toBe(6750)
    // Its own cap, not the rung's 3.
    expect(rules.spawn.maxTargets).toBe(2)
  })

  it('deals a target every quarter of the clock, tightening with the ramp', () => {
    if (FOUR_KEYS?.engine !== 'targets') throw new Error('four keys runs on targets')
    const rules = resolveRules(FOUR_KEYS.rules, FOUR_KEYS.id, 'easy')
    expect(rules.spawn.share).toBe(1 / 4)
    // A quarter of the 6750 a target opens on.
    expect(spawnInterval(rules, 0)).toBe(1688)
    // Speed ramps its clock, and the gap is a share of the clock a target gets *now* —
    // so the arrivals close up on their own as the run goes.
    expect(spawnInterval(rules, 40)).toBeLessThan(spawnInterval(rules, 0))
  })

  it('is four keys worth 1, 2, 2 and 4, reaching 81', () => {
    if (FOUR_KEYS?.engine !== 'targets') throw new Error('four keys runs on targets')
    const { dial } = resolveRules(FOUR_KEYS.rules, FOUR_KEYS.id, 'easy')
    expect(dial.weights).toEqual([1, 2, 2, 4])
    expect(dial.maxSum).toBe(9 * (1 + 2 + 2 + 4))
    expect(dial.maxSum).toBe(81)
  })
})

describe('FOUR BY FOUR', () => {
  const FOUR_BY_FOUR = CHALLENGES.find((mode) => mode.id === challengeId('four-by-four'))

  it('gives a target 8250 ms — 11 000 before the rung, half of Accuracy’s 22 000', () => {
    if (FOUR_BY_FOUR?.engine !== 'targets')
      throw new Error('four by four runs on targets')
    const rules = resolveRules(FOUR_BY_FOUR.rules, FOUR_BY_FOUR.id, 'easy')
    // Double time means half the ring the game at rest gives a target, which is what the
    // 11 000 in the catalog is half of. The figure here is after Hard's 0.75.
    expect(rules.clock.base).toBe(8250)
    // The ring never closes in, because the base mode is Accuracy: the clock a target
    // gets forty hits in is the clock the first one got. What tightens is below.
    expect(rules.clock.ramps).toBe('spawn')
    expect(rampedTimeout(rules, 40)).toBe(rules.clock.base)
    // The rung's three, not one of its own.
    expect(rules.spawn.maxTargets).toBe(3)
  })

  it('deals a target every third of that clock, and closes the gap as the run goes', () => {
    if (FOUR_BY_FOUR?.engine !== 'targets')
      throw new Error('four by four runs on targets')
    const rules = resolveRules(FOUR_BY_FOUR.rules, FOUR_BY_FOUR.id, 'easy')
    expect(rules.spawn.share).toBeCloseTo(1 / 3)
    expect(spawnInterval(rules, 0)).toBe(2750)
    // Accuracy's own ramp, inherited: the ring holds and the arrivals close up, which is
    // the only thing here that gets harder on its own and so the thing that ends a run.
    // FOUR KEYS tightens the other one — its clock — and its gap follows that down.
    expect(spawnInterval(rules, 40)).toBeLessThan(spawnInterval(rules, 0))
  })

  it('is sixteen keys weighted row × column, reaching 900', () => {
    if (FOUR_BY_FOUR?.engine !== 'targets')
      throw new Error('four by four runs on targets')
    const { dial } = resolveRules(FOUR_BY_FOUR.rules, FOUR_BY_FOUR.id, 'easy')
    expect(dial.rows).toBe(4)
    expect(dial.cols).toBe(4)
    expect(dial.weights).toEqual([1, 2, 3, 4, 2, 4, 6, 8, 3, 6, 9, 12, 4, 8, 12, 16])
    // 9 × (1 + 2 + 3 + 4)², which is the dial's own rule rather than a figure to keep.
    expect(dial.maxSum).toBe(9 * 100)
  })

  it('builds its chain the way Accuracy does, and prints no key weights', () => {
    if (FOUR_BY_FOUR?.engine !== 'targets')
      throw new Error('four by four runs on targets')
    const rules = resolveRules(FOUR_BY_FOUR.rules, FOUR_BY_FOUR.id, 'easy')
    // Inherited from the base mode rather than named here: the cheapest route to the
    // target, which is the rule every Accuracy run is already played under. It asked for
    // `spread` once — a key moved in every row — and that pulled against the score on a
    // dial the player is still working out.
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.capabilities.keyHints).toBe(false)
    // Accuracy's 85/15 lean and the ordinary hundred, both a challenge's defaults.
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(rules.scoring.base).toBe(100)
  })

  it('draws nothing when a hit lands', () => {
    // The one challenge that names `null` rather than inheriting a shot: there is no kind
    // that draws this streak, and a beam per key would be sixteen of them.
    expect(FOUR_BY_FOUR?.shot).toBeNull()
  })
})

describe('habit', () => {
  const HABIT = CHALLENGES.find((mode) => mode.id === challengeId('habit'))

  it('deals a drill of nine and lets all nine stand', () => {
    if (HABIT?.engine !== 'targets') throw new Error('habit runs on targets')
    const rules = resolveRules(HABIT.rules, HABIT.id, 'easy')
    expect(rules.spawn.drill).toBe(9)
    // The two have to agree. `ADD_TARGET` refuses a deal that would overflow the board,
    // and a drilled run that lost a target could never reach nine and so never end.
    expect(rules.spawn.maxTargets).toBe(9)
    // Half a second apart, whatever the clock works out to.
    expect(spawnInterval(rules, 0)).toBe(500)
  })

  it('takes the ring off every target and spends no lives', () => {
    if (HABIT?.engine !== 'targets') throw new Error('habit runs on targets')
    const rules = resolveRules(HABIT.rules, HABIT.id, 'easy')
    expect(rules.clock.countsDown).toBe(false)
    expect(rules.lives.count).toBe(Number.POSITIVE_INFINITY)
    expect(rules.lives.expiryCosts).toBe(false)
    // Which is what takes the hearts off the top bar: it draws `lives.count` of them.
    expect(rules.lives.wasteful).toBeNull()
  })

  it('scores on the route alone, because the clock is the contest', () => {
    if (HABIT?.engine !== 'targets') throw new Error('habit runs on targets')
    const rules = resolveRules(HABIT.rules, HABIT.id, 'easy')
    // Not the Accuracy blend every other challenge defaults to. With `countsDown: false`
    // the speed factor is a constant 1, so fifteen points of every hit would be free.
    expect(rules.scoring.weights).toEqual({ acc: 1, spd: 0 })
    expect(rules.scoring.headline).toBe('acc')
    expect(rules.scoring.streak).toBe('optimal')
  })

  it('is the one mode whose standings are ordered by the clock', () => {
    expect(measureOf(challengeId('habit'))).toBe('time')
    expect(measureOf(challengeId('four-keys'))).toBe('score')
    expect(measureOf('accuracy')).toBe('score')
    // A mode nothing is registered under, which is every session booked before a
    // measure existed.
    expect(measureOf('nothing-here')).toBe('score')
  })

  it('pins Hard and keeps no board, like every challenge', () => {
    if (HABIT?.engine !== 'targets') throw new Error('habit runs on targets')
    const rules = resolveRules(HABIT.rules, HABIT.id, 'easy')
    expect(rules.difficulty).toBe('hard')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.capabilities.board).toBe(false)
    expect(rules.capabilities.scored).toBe(true)
  })

  it('leaves the route it walked as footprints on a dance floor', () => {
    expect(HABIT?.shot).toBe('steps')
    expect(schemeOf(challengeId('habit'))).toBe('parquet')
    expect(openingOf(challengeId('habit'))).toBe('ballroom')
    expect(targetFormOf(challengeId('habit'))).toBe('dancers')
    expect(runRules(challengeId('habit'), 'hard').opens).toBe(true)
  })
})

describe('glimpse', () => {
  const GLIMPSE = CHALLENGES.find((mode) => mode.id === challengeId('glimpse'))

  it('shows each number for half a second, whatever rung is asked for', () => {
    for (const difficulty of DIFFICULTY_ORDER) {
      const rules = runRules(challengeId('glimpse'), difficulty)
      expect(rules.spawn.glimpse).toBe(500)
      expect(rules.difficulty).toBe('hard')
      expect(rules.usesDifficulty).toBe(false)
    }
  })

  it('is played in a storm, each target struck by lightning', () => {
    const id = challengeId('glimpse')
    expect(openingOf(id)).toBe('stormFront')
    expect(schemeOf(id)).toBe('storm')
    expect(targetFormOf(id)).toBe('struck')
  })

  it('is Accuracy on Hard in everything but the glimpse', () => {
    const rules = runRules(challengeId('glimpse'), 'easy')
    expect(rules.spawn.maxTargets).toBe(3)
    expect(rules.clock.base).toBe(16500)
    expect(rules.clock.ramps).toBe('spawn')
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(rules.capabilities.board).toBe(false)
  })

  it('spends a heart on a target lost and none on a wasteful hit', () => {
    const rules = runRules(challengeId('glimpse'), 'easy')
    expect(rules.lives.count).toBe(3)
    expect(rules.lives.wasteful).toBeNull()
    expect(rules.lives.expiryCosts).toBe(true)
  })

  it('flashes a bolt from the sum and names its own claims for every tier it can reach', () => {
    expect(GLIMPSE?.shot).toBe('bolt')
    // The tiers, not the words: the copy is the catalog's to change, and a test that
    // restated it would fail on every rewording and on nothing else.
    expect(Object.keys(GLIMPSE?.claims ?? {})).toEqual([
      'board',
      'medal',
      'strong',
      'cold',
    ])
  })

  it('is appended, so no challenge before it changes colour', () => {
    // A challenge's colour is its index. Inserted anywhere but the end, GLIMPSE would
    // have recoloured every challenge after it.
    // The order itself is what is pinned: a colour is derived from the index, so checking a
    // colour against its own index passes whatever the order is.
    // The whole order, so an entry inserted rather than appended anywhere fails here.
    // Appending one means adding it to the end of this list too.
    expect(CHALLENGES.map((mode) => mode.id)).toEqual(
      [
        'four-keys',
        'four-by-four',
        'habit',
        'glimpse',
        'no-slip',
        'sideways',
        'drift',
        'one-key',
        'scramble',
        'freeze',
        'binary',
        'mirror',
        'blackout',
      ].map(challengeId),
    )
    expect(GLIMPSE?.gradient).toEqual(STORM_PAIR)
  })
})

describe('scramble', () => {
  it('is Accuracy Hard on the nine keys, on a dial that scrambles', () => {
    const rules = runRules(challengeId('scramble'), 'hard')
    expect(rules.dial.scramble).toBe(true)
    expect([rules.dial.rows, rules.dial.cols]).toEqual([3, 3])
    expect([...rules.dial.weights]).toEqual([1, 2, 3, 2, 4, 6, 3, 6, 9])
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(rules.lives.count).toBe(3)
    // A wasted route costs a heart at Hard's own bar — said on the entry, since a
    // challenge's default is that it costs none.
    expect(rules.lives.wasteful).toBeCloseTo(0.2)
    expect(rules.capabilities.board).toBe(false)
  })

  it('is the only dial in the catalog that scrambles', () => {
    expect(
      CHALLENGES.filter((mode) => runRules(mode.id, 'hard').dial.scramble).map(
        (mode) => mode.id,
      ),
    ).toEqual([challengeId('scramble')])
  })
})

describe('scramble', () => {
  it('is played at a slot machine, opened by a pulled lever', () => {
    const id = challengeId('scramble')
    expect(openingOf(id)).toBe('leverPull')
    expect(schemeOf(id)).toBe('casino')
    expect(targetFormOf(id)).toBe('chips')
  })
})

describe('one key', () => {
  it('is a little plane in a light-blue sky, on a dial with no sum row', () => {
    const id = challengeId('one-key')
    expect(openingOf(id)).toBe('takeoff')
    expect(schemeOf(id)).toBe('sky')
    expect(runRules(id, 'hard').dial.hidesSum).toBe(true)
  })

  it('is the only dial that hides its sum', () => {
    expect(
      allModes()
        .filter((mode) => mode.engine === 'targets')
        .filter((mode) => runRules(mode.id, 'hard').dial.hidesSum)
        .map((mode) => mode.id),
    ).toEqual([challengeId('one-key')])
  })
})

describe('four by four', () => {
  it('is an azulejo panel: a wall of tiles, keys and targets among them', () => {
    const id = challengeId('four-by-four')
    expect(schemeOf(id)).toBe('azulejo')
    expect(targetFormOf(id)).toBe('tiled')
    expect(runRules(id, 'hard').dial.flush).toBe(true)
    expect(openingOf(id)).toBe('tilework')
    expect(runRules(id, 'hard').opens).toBe(true)
  })
})

describe('four keys', () => {
  it('is a drawing board, with circles ruled and coloured in for targets', () => {
    const id = challengeId('four-keys')
    expect(schemeOf(id)).toBe('drafting')
    expect(targetFormOf(id)).toBe('drafted')
    expect(openingOf(id)).toBe('drawingBoard')
    expect(runRules(id, 'hard').opens).toBe(true)
  })

  it('is the only dial cut from one square', () => {
    expect(
      allModes()
        .filter((mode) => mode.engine === 'targets')
        .filter((mode) => runRules(mode.id, 'hard').dial.proportional)
        .map((mode) => mode.id),
    ).toEqual([challengeId('four-keys')])
  })
})

describe('no slip', () => {
  it('is played on a heart monitor, opened by a shock', () => {
    const id = challengeId('no-slip')
    expect(openingOf(id)).toBe('defibrillator')
    expect(schemeOf(id)).toBe('monitor')
    expect(targetFormOf(id)).toBe('beating')
  })
})

describe('freeze', () => {
  it('is played on a frozen lake, under falling snow', () => {
    const id = challengeId('freeze')
    expect(openingOf(id)).toBe('frostCreep')
    expect(schemeOf(id)).toBe('frost')
    expect(targetFormOf(id)).toBe('discs')
  })

  it('is Accuracy Hard on the nine keys, on a dial that freezes', () => {
    const rules = runRules(challengeId('freeze'), 'easy')
    expect(rules.difficulty).toBe('hard')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.dial.id).toBe('freeze')
    expect(rules.dial.freeze).toBe(true)
    expect(rules.dial.scramble).toBe(false)
    expect(rules.dial.weights).toEqual(NINE_DIAL.weights)
    expect(rules.clock.base).toBe(16500)
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(rules.lives.count).toBe(3)
    expect(rules.lives.wasteful).toBeNull()
    expect(rules.capabilities.board).toBe(false)
  })

  it('fires a sniper and claims the cold', () => {
    const freeze = CHALLENGES.find((mode) => mode.id === challengeId('freeze'))
    expect(freeze?.shot).toBe('sniper')
    expect(freeze?.claims?.board).toEqual([
      ['STILL', 'SUM'],
      ['HELD', 'COLD'],
      ['ICE', 'CLEAR'],
    ])
    expect(freeze?.claims?.cold).toEqual([
      ['FROZE', 'UP'],
      ['THIN', 'ICE'],
    ])
  })

  it('is the only mode whose dial freezes', () => {
    expect(
      allModes()
        .filter((mode) => mode.engine === 'targets')
        .filter((mode) => runRules(mode.id, 'hard').dial.freeze)
        .map((mode) => mode.id),
    ).toEqual([challengeId('freeze')])
  })
})

describe('binary', () => {
  it('is Accuracy Hard on eight keys that are each on or off', () => {
    const rules = runRules(challengeId('binary'), 'easy')
    expect(rules.difficulty).toBe('hard')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.dial.id).toBe('binary')
    expect([rules.dial.rows, rules.dial.cols]).toEqual([2, 4])
    expect(rules.dial.digits).toBe(2)
    expect(rules.dial.weights).toEqual([1, 2, 4, 8, 16, 32, 64, 128])
    expect(rules.dial.maxSum).toBe(255)
    // 16 000 × Hard's 0.75: a twelve-second ring.
    expect(rampedTimeout(rules, 0)).toBe(12000)
    expect(rules.scoring.streak).toBe('none')
    expect(rules.lives.count).toBe(3)
    expect(rules.capabilities.board).toBe(false)
  })

  it('reaches every number in its range, each in as many presses as it has ones', () => {
    // The challenge's whole premise: from a cleared dial, a target's par is the count of
    // its set bits, because each one is a single tap and nothing else needs touching.
    const { dial } = runRules(challengeId('binary'), 'hard')
    const table = parTable(dial, emptyGrid(dial))
    const ones = (n: number): number => n.toString(2).replaceAll('0', '').length
    for (let sum = 0; sum <= 255; sum++) expect(table[sum], `${sum}`).toBe(ones(sum))
  })

  it('opens on a terminal, plays in DOS colours, and wears DOS blue', () => {
    const id = challengeId('binary')
    expect(openingOf(id)).toBe('terminal')
    expect(schemeOf(id)).toBe('dos')
    expect(targetFormOf(id)).toBe('lines')
    expect(runRules(id, 'hard').opens).toBe(true)
    const binary = CHALLENGES.find((mode) => mode.id === id)
    expect(binary?.gradient).toEqual([DOS_BLUE, DOS_BLUE])
    expect(binary?.darkGradient).toEqual([DOS_BLUE, DOS_BLUE])
  })

  it('wears its own mark and fires nothing', () => {
    const binary = CHALLENGES.find((mode) => mode.id === challengeId('binary'))
    expect(binary?.mark).toBe('computer')
    expect(binary?.shot).toBeNull()
    expect(binary?.claims?.board).toEqual([
      ['ALL', 'ONES'],
      ['TOP', 'BYTE'],
      ['FULL', 'BYTE'],
    ])
  })
})

describe('mirror', () => {
  it('is Accuracy Hard on the nine keys, on a dial that mirrors every move', () => {
    const rules = runRules(challengeId('mirror'), 'easy')
    expect(rules.difficulty).toBe('hard')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.dial.id).toBe('mirror')
    expect(rules.dial.mirror).toBe(true)
    expect(openingOf(challengeId('mirror'))).toBe('passingEdge')
    expect(schemeOf(challengeId('mirror'))).toBe('glass')
    expect(targetFormOf(challengeId('mirror'))).toBe('glass')
    // The glass cracks where it is tapped, and Accuracy's three hearts stay.
    expect(rules.lives.tapCosts).toBe(true)
    expect(rules.lives.count).toBe(3)
    expect(rules.lives.expiryCosts).toBe(true)
    expect(rules.dial.orientation).toBe('upright')
    // The nine's weights reflected corner to corner: the ×9 top-left, the ×1 bottom-right.
    expect(rules.dial.weights).toEqual([...NINE_DIAL.weights].reverse())
    expect(rules.dial.weights[0]).toBe(9)
    expect(rules.dial.maxSum).toBe(NINE_DIAL.maxSum)
    expect(rules.clock.base).toBe(16500)
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.capabilities.board).toBe(false)
  })

  it('fires a sniper and wears its own mark', () => {
    const mirror = CHALLENGES.find((mode) => mode.id === challengeId('mirror'))
    expect(mirror?.shot).toBe('sniper')
    expect(mirror?.mark).toBe('mirror')
  })

  it('is the only mode whose dial mirrors', () => {
    expect(
      allModes()
        .filter((mode) => mode.engine === 'targets')
        .filter((mode) => runRules(mode.id, 'hard').dial.mirror)
        .map((mode) => mode.id),
    ).toEqual([challengeId('mirror')])
  })
})

describe('blackout', () => {
  it('is Accuracy Hard on the nine keys, blacked out, with no streak', () => {
    const rules = runRules(challengeId('blackout'), 'easy')
    expect(rules.difficulty).toBe('hard')
    expect(rules.usesDifficulty).toBe(false)
    expect(rules.dial.id).toBe('blackout')
    expect(rules.dial.blackout).toBe(true)
    expect(rules.dial.weights).toEqual(NINE_DIAL.weights)
    expect(rules.clock.base).toBe(16500)
    expect(rules.scoring.streak).toBe('none')
    expect(rules.capabilities.board).toBe(false)
  })

  it('is black all through, fires nothing, and is the latest in the catalog', () => {
    const blackout = CHALLENGES.find((mode) => mode.id === challengeId('blackout'))
    expect(blackout?.shot).toBeNull()
    expect(blackout?.mark).toBe('bulb')
    expect(blackout?.gradient).toEqual(BLACK_PAIR)
    expect(blackout?.darkGradient).toEqual(blackout?.gradient)
    expect(CHALLENGES.at(-1)?.id).toBe(challengeId('blackout'))
  })

  it('opens with the lights going out, and plays dark', () => {
    const id = challengeId('blackout')
    expect(openingOf(id)).toBe('lightsOut')
    expect(schemeOf(id)).toBe('dark')
    expect(targetFormOf(id)).toBe('flashlit')
    expect(runRules(id, 'hard').opens).toBe(true)
  })

  it('are the only modes that open, and never under the tutorial', () => {
    // Every rung of every mode, so a permanent mode cannot pick up an opening by way of
    // a difficulty, and every one of them with the tutorial applied, which never opens.
    const opening = allModes()
      .filter((mode) => mode.engine === 'targets')
      .filter((mode) => DIFFICULTY_ORDER.some((rung) => runRules(mode.id, rung).opens))
      .map((mode) => mode.id)
    expect(opening).toEqual([
      challengeId('four-keys'),
      challengeId('four-by-four'),
      challengeId('habit'),
      challengeId('glimpse'),
      challengeId('no-slip'),
      challengeId('drift'),
      challengeId('one-key'),
      challengeId('scramble'),
      challengeId('freeze'),
      challengeId('binary'),
      challengeId('mirror'),
      challengeId('blackout'),
    ])
    for (const mode of allModes()) {
      expect(runRules(mode.id, 'hard', true).opens, mode.id).toBe(false)
    }
  })

  it('leaves every other mode without an opening, in day colours', () => {
    const dressed = [
      challengeId('glimpse'),
      challengeId('no-slip'),
      challengeId('one-key'),
      challengeId('scramble'),
      challengeId('freeze'),
      challengeId('binary'),
      challengeId('blackout'),
      challengeId('mirror'),
      // Dressed in its own way: see 'four keys'.
      challengeId('four-keys'),
      // Dressed in its own way: see 'four by four'.
      challengeId('four-by-four'),
      // Dressed in its own way: see 'habit'.
      challengeId('habit'),
      // Dressed in its own way: see 'DRIFT'.
      challengeId('drift'),
    ]
    for (const mode of allModes().filter((m) => !dressed.includes(m.id))) {
      expect(openingOf(mode.id), mode.id).toBeNull()
      expect(schemeOf(mode.id), mode.id).toBe('day')
      expect(targetFormOf(mode.id), mode.id).toBe('discs')
    }
  })

  it('is the only mode whose dial is blacked out', () => {
    expect(
      allModes()
        .filter((mode) => mode.engine === 'targets')
        .filter((mode) => runRules(mode.id, 'hard').dial.blackout)
        .map((mode) => mode.id),
    ).toEqual([challengeId('blackout')])
  })
})

describe('a challenge and the board it does not keep', () => {
  it('is scored but keeps no board, with no spec saying so', () => {
    // The whole of the split, on the catalog's own entry — which names no capabilities
    // at all, so both answers come from `defineChallenge` and the base mode rather than
    // from the spec. A challenge run has a figure worth showing and counting, and no
    // mode × difficulty leaderboard behind it.
    const fourKeys = CHALLENGES.find((mode) => mode.id === challengeId('four-keys'))
    if (fourKeys?.engine !== 'targets') throw new Error('four keys runs on targets')
    expect(fourKeys.rules.capabilities.board).toBe(false)
    expect(fourKeys.rules.capabilities.scored).toBe(true)
  })

  it('refuses a spec that claims a board, whatever else the patch says', () => {
    // Review focus 2. `patchRules` merges capabilities, so a force applied to the base
    // rather than to the result would be overwritten by exactly this spec — and the
    // catalog's own entry names no capabilities, so the wrong order would have shipped
    // green and failed on the second challenge anybody wrote.
    const greedy = defineChallenge({
      slug: 'greedy',
      label: msg`GREEDY`,
      description: msg`Wants a board it cannot have.`,
      base: SPEED,
      from: OPENS,
      until: OPENS + DAY,
      rules: { capabilities: { board: true, coached: true } },
    })
    if (greedy.engine !== 'targets') throw new Error('greedy runs on targets')
    expect(greedy.rules.capabilities.board).toBe(false)
    // And the rest of the patch is untouched — the force is one field, not a reset.
    expect(greedy.rules.capabilities.coached).toBe(true)
  })

  it('keeps every challenge in the catalog off the boards', () => {
    // A sweep rather than one example, so a hand-written entry cannot slip past.
    for (const challenge of CHALLENGES) {
      if (challenge.engine !== 'targets') continue
      expect(challenge.rules.capabilities.board).toBe(false)
    }
  })
})

describe('what a challenge is scored and spent by unless it says otherwise', () => {
  it('counts like Accuracy, whichever mode it was built on', () => {
    // SPEED leans 85/15 towards the clock. A challenge built on it inherited that lean
    // and was quietly a Speed run with a different dial.
    const onSpeed = defineChallenge({
      slug: 'on-speed',
      label: msg`ON SPEED`,
      description: msg`Built on speed.`,
      base: SPEED,
      from: OPENS,
      until: OPENS + DAY,
    })
    if (onSpeed.engine !== 'targets') throw new Error('targets')
    expect(onSpeed.rules.scoring.weights).toEqual(ACCURACY.rules.scoring.weights)
    expect(onSpeed.rules.scoring.streak).toBe('optimal')
    expect(SPEED.rules.scoring.streak).not.toBe('optimal')
  })

  it('costs no life for a wasteful hit, whichever mode it was built on', () => {
    // ACCURACY spends one, which is the rule that board is about. A challenge is strange
    // in several ways at once and gives a day to work them out.
    const onAccuracy = defineChallenge({
      slug: 'on-accuracy',
      label: msg`ON ACCURACY`,
      description: msg`Built on accuracy.`,
      base: ACCURACY,
      from: OPENS,
      until: OPENS + DAY,
    })
    if (onAccuracy.engine !== 'targets') throw new Error('targets')
    expect(onAccuracy.rules.lives.wastefulCostsLife).toBe(false)
    expect(ACCURACY.rules.lives.wastefulCostsLife).toBe(true)
    // The clock still takes one. A life going to an expiry is the clock doing its job.
    expect(onAccuracy.rules.lives.expiryCostsLife).toBe(true)
  })

  it('lets a spec ask for a lean of its own', () => {
    // Defaults, not forces — unlike the board, which no challenge may keep.
    const leaning = defineChallenge({
      slug: 'leaning',
      label: msg`LEANING`,
      description: msg`Wants the clock to matter.`,
      base: SPEED,
      from: OPENS,
      until: OPENS + DAY,
      rules: {
        scoring: { weights: { acc: 0.2, spd: 0.8 } },
        lives: { wastefulCostsLife: true },
      },
    })
    if (leaning.engine !== 'targets') throw new Error('targets')
    expect(leaning.rules.scoring.weights).toEqual({ acc: 0.2, spd: 0.8 })
    expect(leaning.rules.lives.wastefulCostsLife).toBe(true)
  })

  it('reads the Accuracy blend as a run about the route', () => {
    // The blend leans towards the route, so a challenge leads its stats with it rather
    // than with the clock.
    expect(runRules(challengeId('four-keys'), 'hard').scoring.headline).toBe('acc')
    expect(runRules(challengeId('four-keys'), 'hard').scoring.weights).toEqual({
      acc: 0.85,
      spd: 0.15,
    })
  })
})

describe('NO SLIP', () => {
  const rules = runRules(challengeId('no-slip'), 'hard')

  it('is Accuracy on Easy, with three hearts for the clock and none for a slip', () => {
    expect(rules.difficulty).toBe('easy')
    expect(rules.lives).toEqual({
      count: 3,
      wasteful: 1,
      wastefulTakesAll: true,
      expiryCosts: true,
      tapCosts: false,
    })
  })

  it("wears the heart monitor's green", () => {
    const NO_SLIP = CHALLENGES.find((mode) => mode.id === challengeId('no-slip'))
    expect(NO_SLIP?.gradient).toEqual(MONITOR_PAIR)
  })

  it('builds no streak, draws no shot, and is ranked by hits', () => {
    expect(rules.scoring.streak).toBe('none')
    expect(rules.scoring.measure).toBe('hits')
    expect(measureOf(challengeId('no-slip'))).toBe('hits')
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
  })
})

describe('SIDEWAYS', () => {
  const rules = runRules(challengeId('sideways'), 'easy')
  const accuracyHard = runRules('accuracy', 'hard')

  it('is Accuracy Hard on a dial lying on its side', () => {
    expect(rules.difficulty).toBe('hard')
    expect([...rules.dial.weights]).toEqual([3, 6, 9, 2, 4, 6, 1, 2, 3])
    expect(rules.dial.orientation).toBe('sideways')
    expect(rules.dial.maxSum).toBe(324)
    expect(rules.clock).toEqual(accuracyHard.clock)
    expect(rules.spawn).toEqual(accuracyHard.spawn)
    expect(rules.scoring.streak).toBe('optimal')
    expect(rules.scoring.weights).toEqual({ acc: 0.85, spd: 0.15 })
    expect(rules.lives.count).toBe(3)
  })

  it('is the only dial in the catalog that is not upright', () => {
    const turned = CHALLENGES.filter(
      (mode) => mode.engine === 'targets' && mode.rules.dial.orientation !== 'upright',
    ).map((mode) => mode.id)
    expect(turned).toEqual([challengeId('sideways')])
  })
})

describe('DRIFT', () => {
  const rules = runRules(challengeId('drift'), 'easy')
  const accuracyHard = runRules('accuracy', 'hard')

  it('is Accuracy Hard whose numbers drift a step a second', () => {
    expect(rules.difficulty).toBe('hard')
    expect(rules.dial.id).toBe('nine')
    expect(rules.spawn.drift).toBe(1000)
    expect(rules.clock).toEqual(accuracyHard.clock)
    expect(rules.lives.count).toBe(3)
  })

  it('is scored on speed alone, and strikes on a target caught before it moved', () => {
    expect(rules.scoring.weights).toEqual({ acc: 0, spd: 1 })
    expect(rules.scoring.headline).toBe('spd')
    expect(rules.scoring.streak).toBe('fresh')
  })

  it('is the only mode whose numbers move', () => {
    const drifting = CHALLENGES.filter(
      (mode) => mode.engine === 'targets' && mode.rules.spawn.drift !== null,
    ).map((mode) => mode.id)
    expect(drifting).toEqual([challengeId('drift')])
  })

  it('is a lava lamp: pink glass, a lump of wax rising before the run, and every target a lump', () => {
    const id = challengeId('drift')
    expect(schemeOf(id)).toBe('lava')
    expect(openingOf(id)).toBe('lavaLamp')
    expect(targetFormOf(id)).toBe('blobs')
    expect(runRules(id, 'hard').opens).toBe(true)
  })

  it('is dressed without touching a rule, so its board stays comparable', () => {
    expect(rules.scoring.weights).toEqual({ acc: 0, spd: 1 })
    expect(rules.spawn.drift).toBe(1000)
    expect(rules.lives.count).toBe(3)
  })
})
