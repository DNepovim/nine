#!/usr/bin/env node

// Hands the web build's source maps to PostHog, then makes sure none of them ships.
//
// `build:web` exports with `--source-maps`, so `dist/` comes out with a `.map` beside every
// bundle. Those maps are what turn a minified production stack into file, line and
// function in PostHog's error tracking — and they are the app's whole source, so they go
// to PostHog and nowhere else.
//
// With PostHog credentials in the environment (HOG_PERSONAL_API_KEY, HOG_PROJECT_ID and
// HOG_HOST — set on the EAS production environment, see .eas/workflows/deploy.yml),
// `hog error-tracking process` injects a chunk id and the release into each bundle, uploads the maps against
// them, and with `--delete-after` removes the maps and their `sourceMappingURL` comments.
// The injected bundles are the ones that must be served, which is why this runs before
// workbox hashes them into the precache and before anything is deployed.
//
// Without credentials — a local `pnpm build:web`, a fork — there is nothing to upload to,
// and an upload that fails is not worth holding a deploy for: the build is still good,
// only its stacks stay minified. Either way the maps are then deleted here, and the last
// check fails the build if a single one is left. Shipping a map is the one outcome this
// script exists to rule out.

const { execFileSync } = require('node:child_process')
const { readdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const DIST = 'dist'

const filesUnder = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))

// The release the maps are filed under is the build id every event already carries as
// `build` — set once by `build:web` and read here rather than re-derived from git, which
// an EAS checkout may not have. Without it the upload is skipped like any other gap.
const upload = () => {
  const missing = [
    'HOG_PERSONAL_API_KEY',
    'HOG_PROJECT_ID',
    'HOG_HOST',
    'EXPO_PUBLIC_BUILD_ID',
  ].filter((key) => !process.env[key])
  if (missing.length > 0) {
    console.warn(`Source maps not uploaded: ${missing.join(', ')} not set.`)
    return
  }
  try {
    execFileSync(
      'pnpm',
      ['run', 'sourcemaps:upload', '--release-version', process.env.EXPO_PUBLIC_BUILD_ID],
      { stdio: 'inherit' },
    )
  } catch {
    console.warn('Source map upload failed; deploying without readable stacks.')
  }
}

// A comment that points a browser at a map, in either of the two forms bundlers write.
const MAP_COMMENT = /[#@] sourceMappingURL=/
const TRAILING_COMMENT = /^\s*(\/\/[#@] .*|\/\*[#@] .*\*\/)\s*$/

// Whatever the upload left behind: the maps themselves, and the comments in the bundles
// that point a browser at them. Only the block of whole-line comments at the very end of
// a file is touched — that is where bundlers put them (Metro ends on `sourceMappingURL`
// then `debugId`) — so nothing inside a minified line can be cut.
const stripComments = (text) => {
  const lines = text.split('\n')
  let i = lines.length - 1
  while (i >= 0 && (lines[i].trim() === '' || TRAILING_COMMENT.test(lines[i]))) i--
  const tail = lines.slice(i + 1).filter((line) => !MAP_COMMENT.test(line))
  return [...lines.slice(0, i + 1), ...tail].join('\n')
}

const strip = () => {
  for (const file of filesUnder(DIST)) {
    if (file.endsWith('.map')) {
      rmSync(file)
      continue
    }
    if (!file.endsWith('.js') && !file.endsWith('.css')) continue
    const text = readFileSync(file, 'utf8')
    const stripped = stripComments(text)
    if (stripped !== text) writeFileSync(file, stripped)
  }
}

upload()
strip()

// Neither a map nor a pointer to one, in any file: a pointer left behind would have a
// browser ask the site for a map, and is the first sign one was meant to be there.
const left = filesUnder(DIST).filter(
  (file) => file.endsWith('.map') || MAP_COMMENT.test(readFileSync(file, 'utf8')),
)
if (left.length > 0) {
  console.error(`Source maps or references still in ${DIST}/:\n  ${left.join('\n  ')}`)
  process.exit(1)
}
console.log(`No source maps or references left in ${DIST}/.`)
