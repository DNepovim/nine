---
name: review
description: The quality pass before shipping — `/review <slug>`, "review this", "code review before I ship". Runs the built-in `/code-review` over the work, then the house pass this repo cares about: domain language, no mode branching outside modes/, extracted strings, How to Play currency. Sixth stage of the development cycle; hands to ship.
---

# Review

**`verify`** asked whether the code does what was promised. This asks whether it is
code this repo wants to keep. Different question, different findings, and it comes
second on purpose: reviewing code whose behaviour is still wrong wastes both passes.

Read `.claude/skills/sdlc/PROTOCOL.md`, load the item — the spec's **## Review
focus**, and the plan's **## Build notes** and the verdict line of its verification
log, nothing else. Start with the **## Review focus** — the three to five things written down while the design was still
in someone's head. Those are the findings most worth confirming, and the ones a
generic review is least likely to see.

```bash
git status --short
git diff --stat
```

`/code-review` reads the full diff itself. Open individual files only where the house
pass needs them.

## Step 1 — The built-in review

Invoke **`/code-review`** over the current diff, at **`medium`** when the diff is
under ~300 changed lines (`git diff --shortstat`) and **`high`** above that or when
it touches the schema, scoring or the rules. It finds correctness bugs **and**
reuse/simplification/efficiency cleanups, so it is the only automated pass this stage
runs. Let it run; don't duplicate it by hand.

Then take its findings and **triage them against this item**, rather than applying
them blind:

- **A real defect in this work** — fix it, or hand it back to **`build`** if it is a
  task's worth.
- **A pre-existing problem the diff merely touched** — note it, leave it. It is its own
  work item; list it in the write-up rather than stopping to ask.
- **Something the spec decided deliberately** — say so and keep the spec's choice. A
  review finding is not senior to a decision somebody made on purpose.

## Step 2 — Review focus, confirmed one by one

For each item in the spec's **## Review focus**: say whether the code has the problem,
and show why not when it doesn't — the line, the guard, the test. "Checked, fine" for
five of them is not a pass, it is a skipped step.

If one of them turns out to be real, it is a `build` task with a test pinned to it,
not a quick fix in the review.

## Step 3 — The house pass

What `/code-review` has no way to know. Each of these is a rule this repo states
somewhere and pays for when it is broken:

| Check               | What to look for                                                                                                                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Domain language** | Identifiers, comments and copy use `CLAUDE.md`'s words — **run**, **board**, **grid**, **dial**, **fortune**, **record** vs **medal** vs **achievement**. A new word the spec named has its row in `docs/domain.md` and its one-liner in `CLAUDE.md`. |
| **Mode branching**  | Nothing outside `modes/` reads a mode's name. A `mode === 'trainee'` in a screen is a missing **capability** or a missing rule.                                                                                                                       |
| **Value maps**      | No ternary chain or `switch` selecting a value from a known set. `as const satisfies Record<Union, V>`, so adding a member breaks the build instead of a screen.                                                                                      |
| **Strings**         | Every player-visible string is in the catalogs, with Czech. `pnpm i18n:verify` is the gate, but read the Czech too — an extracted-but-English string passes the gate.                                                                                 |
| **How to Play**     | If the diff touched controls, targets, timers, modes, difficulty, scoring, streaks or lives, is `how-to-play-overlay.tsx` still true? This is the check `CLAUDE.md` asks for at the end of every task; it ends here.                                  |
| **Design**          | Colours, type and motion from the **`design-guide`** scales, both themes, contrast held.                                                                                                                                                              |
| **Comments**        | They explain _why_. A comment restating the line above it is noise; a removed explanation of a decision is a loss.                                                                                                                                    |
| **Tests**           | Pure functions in `lib/` and machine helpers have colocated tests covering the edges, not only the happy path.                                                                                                                                        |

## Step 4 — Re-check, only if you changed code

`/code-review` already covered simplification, so there is no separate `simplify` pass.
If Steps 1–3 changed any code, run `pnpm typecheck` and the tests of the files you
touched. Leave the full **`check`** to the ship stage.

## Step 5 — Write it up and hand off

A **## Review** section in `plan.md`: what was found, what was fixed, what was
deliberately left and why, and anything worth its own work item later. The last list
is the one that pays off — it is where the next `brainstorm` starts.

`Stage: review`. Then:

- **Something needs real work** — `Next: /build <slug>`, and say what reopens. Back
  through **`verify`** afterwards; a fix that skipped verification is an unverified
  build with a review attached.
- **Clean** — `Next: /cairn:land <slug>`.

## Hand off

Write `Next:`, then invoke that skill — **`build`** when something reopened (counted
as going backwards, per the protocol), otherwise **`cairn:land`** (the ship stage):

`Next: /cairn:land <slug>` — checks, the news entry, the commit, the branch or `main`, and
the deploy offer. `cairn:land` reads `.claude/skills/sdlc/LANDING.md` and this item's spec for the _why_ behind the commit and
the PR.
