# Siege: a strike hits twice, towers burn

Slug: siege-strike-fire
Stage: shipped
Next: push main, then /deploy
Track: small
Branch: feat/siege-strike-fire
Started: 2026-12-21

Local ticket #66. Remainder of #3 (first part shipped in PR 4).

## Problem

On a tall wall a clean route fells a tower outright, however many hits it had left, so a
wall's height stops mattering the moment the player can read it; and a tower that has been
hit looks the same as an untouched one apart from its height, so the wall gives no sign of
being under attack.

## Appetite

An evening. Decided by the user (2026-12-21): small track, no new domain word, no schema.

## Shape

The player is on a siege, dialling at the wall.

- They land on a tower's number by a **strike** (the shortest route there is). Today that
  fells the tower whole. After this it takes **two** hits off; a tower with two or fewer hits
  left still falls, a taller one is left standing, chipped, with a new number to find.
- A tower that has been hit **burns**: a flame on its top, drawn in the one red a siege may
  use. Visual only; nothing about the fight changes because of it.

Areas:

- **The siege machine** (`machines/siege.ts`, `land`): a strike's cost on a tower goes from
  "all of it" to two hits, one number in `constants/siege.ts`. The comment above `land` that
  says a clean tower "comes down whole" is rewritten with it.
- **The tower drawing** (`components/game/siege-tower.tsx`): a flame once `left < hits`.
  Check `flame-coat.tsx` / `dial-flames.tsx` for something to reuse before drawing a new one.
- **How to Play**: if the guide says a perfect route fells a tower whole, it changes.
- **Copy**: nothing new expected; if any, `pnpm i18n:extract`.

Not the engine's business: this is the adventure engine, not a mode's rule; no `RunRules`.

## In / Out / Rabbit holes

**In**

- A strike takes two hits off a tower, not the whole tower.
- A flame on any tower that has been hit, in the siege's one red.

**Out**

- Fire that does anything (spreads, costs, relights) — decided visual only.
- Blood, ambush tuning (soldiers too close, too many) and death in an ambush — wait for #5,
  since there is no ambush on stage one today.
- A feature flag (not asked for).
- Re-tuning tower counts, hits or the stage ramp.

**Rabbit holes**

- Strike on a 2-hit tower is unchanged, so the first stage plays as before; the difference
  appears only from stage with 3 or more hits. That is the intent, but the siege tests that
  assert "a clean press fells a tower" need rewriting against a 4-hit tower.
- The red: a siege may use one red only (design guide). Take it from the existing token,
  do not add a hue.
- A flame on every hit tower may be busy on a six-tower wall; if it is, only draw it on
  towers with half or fewer hits left. Decide by looking at it, not in advance.

## Tasks

- [x] `constants/siege.ts`: `STRIKE_HITS = 2`, with a comment.
- [x] `machines/siege.ts` `land`: a clean press takes `STRIKE_HITS`, never below zero; update
      the comment above it.
- [x] `machines/siege.test.ts`: strike on a 4-hit tower leaves 2; strike on a 2-hit tower
      fells it; a scrambled press still takes one.
- [x] `components/game/siege-tower.tsx`: flame on a chipped tower, in the siege red.
- [x] How to Play: update if it describes strike or perfect route in a siege.
- [x] `pnpm i18n:extract` if any copy changed; `check`.

## Acceptance criteria

1. A clean (shortest-route) press on a tower with 4 hits left leaves it with 2.
2. A clean press on a tower with 2 or fewer hits left fells it.
3. A press that is not clean still takes exactly one hit.
4. A standing tower with fewer hits left than it started with shows a flame (rubble shows none); an untouched one does not.
5. The flame uses the siege's red and nothing else new in colour.
6. Nothing else in the siege changes: tower counts, warriors, scoring.
7. `pnpm check` and `pnpm i18n:verify` pass; How to Play is accurate.

## Build notes

- Flame is its own component, `components/game/siege-flame.tsx`, drawn in `blood` (the
  siege's one red, already passed to `SiegeField`); `CHIP_MS` is now exported from
  `siege-tower.tsx` so the flame sinks on the tower's own timing.
- Decided: rubble carries no flame (criterion 4 amended to say so); a flame shows on any
  standing tower that has been hit — the "half or fewer" fallback was not needed to decide.
- Not looked at on a device: how busy a six-tower wall is with flames. `verify` should.
- Guide: `how-to-play-adventure.tsx` bullet and comment updated; Czech written.
- `siege.test.ts`: clean-route test split into "tall tower keeps standing" and "fells a
  tower with a strike or fewer left". 45/45 pass; `tsc`, eslint and `i18n:verify` clean.

## Verification log

Verdict: 5 PASS, 2 SKIPPED (4 and 5, the flame, not driven in the app by the user's choice), 0 FAIL.

| #   | Criterion                                | Result  | Evidence                                                                     |
| --- | ---------------------------------------- | ------- | ---------------------------------------------------------------------------- |
| 1   | Strike on 4 left leaves 2                | PASS    | `siege.test.ts` "takes a strike off a tall tower" (5 left → 3 = STRIKE_HITS) |
| 2   | Strike on 2 or fewer left fells          | PASS    | `siege.test.ts` "fells a tower that had a strike or fewer left" (1 and 2)    |
| 3   | Unclean press still takes one            | PASS    | existing chip tests unchanged and green (45/45)                              |
| 4   | Hit standing tower shows a flame         | SKIPPED | not driven; `tsc` and eslint clean, flame logic read only                    |
| 5   | Flame in the siege's red only            | SKIPPED | not driven; the colour is the `blood` prop already passed to `SiegeField`    |
| 6   | Nothing else in the siege changes        | PASS    | diff touches `land`, one constant, the tower drawing, guide; 2494/2494 tests |
| 7   | `check` and `i18n:verify`; guide current | PASS    | `pnpm check` green (79 pre-existing lint warnings, 0 errors); Czech written  |

## Review

`/code-review` (medium), seven findings, no Review focus section (small track).

- Fixed: flicker was started in render and restarted on every redraw — now an effect on
  mount. Flame is split so an untouched wall runs no animation. A felled tower's flame no
  longer blinks off at the hit: it sinks and fades with the tower. `CHIP_MS` moved to
  `constants/siege.ts` beside `STONE_MS`.
- Left: `TOWER_HEIGHT = 36` is a copy of the tower's drawn height, and the flame is not
  anchored to the per-tower `hand` lean; check on a device that it sits on the top.
- Left: the guide says every hit tower burns; keep it in step if the flame is later limited.
- Not driven in the app (user's choice), so criteria 4 and 5 stay SKIPPED.
