# Landing rules — nine

What the generic **`cairn:land`** skill reads for this repo (`workflow.landRules`
in `.claude/cairn.json`). It is the **ship** stage of the cycle: `review` hands
here with `Next: /cairn:land <slug>`. The `ship` mode from before is now
`land main`.

## Work item

`docs/work/<date>-<slug>/` — find it with:

```bash
grep -H '^Stage:\|^Next:' docs/work/*/spec.md 2>/dev/null
```

Read `spec.md` (problem, shape) and `plan.md` (what was built, what `verify`
found, what `review` left). If `Stage:` is not `review`, ask the
**`sdlc-advisor`** first, per `PROTOCOL.md`, whether to run the missing stage.

The **## Problem** section is also the best source for the announcement below.

## Gate

1. The **`check`** skill (lint, Prettier, types, Knip, tests, i18n). Skip only
   when `verify` ran it this session and nothing changed since.
2. The dependency audit the deploy workflow gates on:

   ```bash
   pnpm audit --audit-level high
   ```

   A failure is fixed in this landing: a `pnpm.overrides` entry in
   `package.json` raising the package to its patched version, `pnpm install`,
   audit again. The override and its lockfile are their own `fix(deps)` commit.
   Ignoring an advisory (`auditConfig.ignoreGhsas`) is the user's decision.

## Pre-land steps

Checked in the working tree; a change committed before landing started is
caught later by `deploy`'s own pass.

### Migrations — `supabase/migrations/`

If `git status --short supabase/migrations/` shows files, ask (straight to the
user — a production write):

- **"Yes, push now"** — `pnpm db:push`, wait for success; on failure stop.
  (Recommended for `land main`)
- **"No, skip"**

### Project config — `supabase/config.toml`

Production's auth and API settings (site URL, OTP, rate limits, secure email
change, the Resend SMTP block), pushed from `[remotes.production]`. If it
changed, ask:

- **"Yes, push the config"** — `pnpm config:push`. It refuses if the sender is
  a placeholder or `RESEND_API_KEY` is unset, then the CLI prints a diff and
  asks. **Never `--yes`, never answer that prompt** — show the diff and hand
  the decision back. (Recommended for `land main`)
- **"No, skip"** — say which settings stay as production has them.

In branch mode this puts a setting live before its code merges; say so.

### Release announcement — `constants/news.ts`

Only when the diff has something player-visible (not refactors, CI, deps,
internal fixes). Ask **"Yes, announce it"** / **"No"**. If yes, draft and show
the entry before writing it, with **"Use it" / "Edit" / "Skip the
announcement"**; "Edit" without text → ask again with drafts to pick from.

- `id` — short, kebab-case, permanent, never reused ("seen" is keyed on it).
- `icon` — an Ionicons name. `accent` — one of `#4C7EFF`, `#7273D2`,
  `#c36282`, `#E5534B`, `#FF8C00`.
- `title` — a few words, sentence case (upper-cased in the UI).
- `body` — markdown, one to three short sentences, ~30 words at most: what the
  player can now do, then stop. No preamble, no reassurance, no comparison with
  before, no dash-led asides, no specifics (colours, timings, counts, files,
  how it was built). Bullets only for a real list. Read it back and cut again.
  **One array entry is one paragraph** — never split a sentence across entries;
  a newline inside a paragraph is a hard break in the app. Join paragraphs with
  `'\n\n'`.

Add it under today's date (append to that release's `items`, else a new release
at the **top**), re-run `pnpm check`, and it goes in the same commit as the
feature.

## Branch, commit, push

- **No pull requests on this project** (Dominik, 2026-12-18). Work is built on a
  branch `<type>/<kebab-summary>` in its own worktree; once the ticket is approved
  (accept → Schválit), rebase it onto local `main` (`git -C <wt> rebase main`),
  fast-forward `main` (`git merge --ff-only <branch>`) and run the full `check`.
  Never ask branch-or-PR, never run `gh pr create`.
- Commit with this repo's **`commit`** skill.
- Pushing `main` is its own step, not part of the rebase.
- A push to `main` runs the static checks only — no build, no deploy. Players
  keep the previous build until `deploy`.

## Deploy

The **`deploy`** skill. Never deploy any other way (`CLAUDE.md` → Rules).

## Close the item

Set `Stage: shipped` in `spec.md` and `Next:` to what is left — `—` when on
`main` and deployed, `merge the PR` in branch mode, `/deploy` when on `main`
and waiting. Add one line under the plan's review section: the commit sha and
the PR URL. The folder stays.
