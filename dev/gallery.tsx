import { i18n } from '@lingui/core'
import { isNonEmptyArray, isNotNull } from 'narrowland'
import { useState } from 'react'
import { Pressable, ScrollView, Text, View } from 'react-native'

import { StepUpToast } from '@/components/game/step-up-toast'
import { FeedbackReplyOverlay } from '@/components/overlays/feedback-reply-overlay'
import { GameOverOverlay } from '@/components/overlays/game-over-overlay'
import { HowToPlayOverlay } from '@/components/overlays/how-to-play-overlay'
import { MenuOverlay } from '@/components/overlays/menu-overlay'
import { NextVoteDialog } from '@/components/overlays/next-vote-dialog'
import { NextVoteResultsDialog } from '@/components/overlays/next-vote-results-dialog'
import { PausedOverlay } from '@/components/overlays/paused-overlay'
import { RatingOverlay } from '@/components/overlays/rating-overlay'
import { ReplayConsentOverlay } from '@/components/overlays/replay-consent-overlay'
import { StepUpOverlay } from '@/components/overlays/step-up-overlay'
import { TutorialDoneModal } from '@/components/overlays/tutorial-done-modal'
import { WhatsNewOverlay } from '@/components/overlays/whats-new-overlay'
import { SplashScreen } from '@/components/splash-screen'
import {
  achievement,
  ACHIEVEMENT_IDS,
  type AchievementId,
} from '@/constants/achievements'
import { DEFAULT_DIAL_CORNERS } from '@/constants/dial-hints'
import { FLAGS } from '@/constants/features'
import { AdventureSection } from '@/dev/adventure-section'
import {
  CHALLENGE_TAG,
  ChallengeCardVariant,
  type ChallengeCase,
} from '@/dev/challenge-card-variant'
import { GalleryButton } from '@/dev/gallery-button'
import {
  isVariant,
  type Action,
  type Entry,
  type Section,
  type Tier,
  type Variant,
} from '@/dev/gallery-entry'
import { GallerySearch } from '@/dev/gallery-search'
import { GallerySection } from '@/dev/gallery-section'
import { openSection, show, useOpenSection, useShown } from '@/dev/gallery-state'
import { ProfileVariant } from '@/dev/profile-variant'
import {
  NAME_TAG,
  SCORE_TAG,
  ScoreStripVariant,
  type NameLength,
  type ScoreLength,
} from '@/dev/score-strip-variant'
import { StrikeVariant } from '@/dev/strike-variant'
import { WeeklyRecapOverlay } from '@/dev/weekly-recap/recap-overlay'
import { requestAnnouncements } from '@/hooks/use-announcement-request'
import { ChampionsProvider } from '@/hooks/use-champions'
import { FlagsProvider } from '@/hooks/use-flags'
import type { LostMedalNews } from '@/hooks/use-lost-medals'
import { togglePhoenix } from '@/hooks/use-phoenix-request'
import { requestSummary } from '@/hooks/use-summary-request'
import { requestTutorial } from '@/hooks/use-tutorial-request'
import { EMPTY_STORE } from '@/lib/achievement-store'
import { achievementAnnouncement, type AchievementFacts } from '@/lib/achievements'
import {
  announcementFor,
  type Announcement,
  type AnnouncementId,
  type Period,
} from '@/lib/announcements'
import { emptyCareer } from '@/lib/career'
import {
  NO_CHAMPIONS,
  playerMarks,
  type Champions,
  type RecordScreen,
} from '@/lib/champions'
import type { FeedbackQuote } from '@/lib/feedback-reply'
import { gameOverTitle } from '@/lib/game-over-title'
import type { Medal, MedalPeriod } from '@/lib/medals'
import type { ShapeKind } from '@/lib/recap'
import { NO_PLACES } from '@/lib/session-places'
import type { SessionSummary, SummaryPlace } from '@/lib/session-summary'
import {
  invitePool,
  openerPool,
  STEP_UP_BOARD,
  STEP_UP_REASONS,
  type StepUpReason,
} from '@/lib/step-up'
import type { Award } from '@/lib/winnings'
import { awardBlocks } from '@/lib/winnings-announcement'
import { emptyStats } from '@/machines/game'
import {
  DIFFICULTIES,
  type Difficulty,
  type Measure,
  type Mode,
  type ScoredMode,
} from '@/modes'
import { challengeId } from '@/modes/challenges/define'

// NINE_DEV_GALLERY — a marker for the bundle check. `pnpm build:web` must not contain
// this string: the gallery is reached through a `__DEV__` dynamic import, which
// babel-preset-expo folds away before Metro collects dependencies, so none of this file
// should reach a production bundle. Grep dist/ for the marker to prove it.
//
// Lives outside app/ on purpose. Expo Router registers every file under app/ through
// require.context, so a route here would ship and be reachable by URL in production.
//
// It renders the real overlays inside the running app, so it sees the real board store,
// the real champions, the real fonts and the real theme. A workshop outside the app
// would have to fake all four, and a faked board store is a second implementation of
// the thing being looked at.

// Every door open. The gallery exists to put a screen in front of you; one that hid the
// With friends tabs because the desk it runs on reaches nothing would be a gallery with
// a hole in it. This used to say `role="admin"`, which stopped being the same thing the
// moment a feature could be switched off for everybody — `multiplayer` is, and an admin
// does not reach it.
const EVERY_FEATURE = new Set(FLAGS)

const RUN = {
  score: 4820,
  hits: 37,
  gameTimeMs: 4 * 60_000 + 12_000,
  strikes: 6,
  avgAccuracy: 84,
  avgSpeed: 71,
  // Two, so the row can be seen wrapping beside the EARNED label.
  achievements: [
    { id: 'flawlessTen', stage: null },
    { id: 'steadyHand', stage: 'extreme' },
  ] as const,
}

// Blank figures behind the card a tapped achievement chip opens. The gallery is for
// looking at the screens, not at one player's progress — every bar in that card sits at
// zero here, which is still enough to see the card itself.
const FACTS: AchievementFacts = {
  career: emptyCareer(),
  stats: emptyStats(),
  run: {
    mode: 'accuracy',
    difficulty: 'extreme',
    score: RUN.score,
    hits: RUN.hits,
    maxStreak: 0,
    cleanHits: 0,
    parHits: 0,
    longestRoute: 0,
    swept: false,
    sweptHit: false,
    sweptStrike: false,
    elapsedMs: RUN.gameTimeMs,
    avgAccuracy: RUN.avgAccuracy,
    avgSpeed: RUN.avgSpeed,
    personalBest: false,
    finished: true,
    endedAt: new Date(),
  },
  standings: [],
  crown: false,
  crossed: [],
  guideRead: true,
  feedbackAnswered: true,
  sessionPlaces: NO_PLACES,
  now: new Date(),
}

const noop = () => {
  // The gallery is for looking, not for driving the machine.
}

const MODE_CODE = {
  trainee: 'TRN',
  accuracy: 'ACC',
  speed: 'SPD',
} as const satisfies Record<Mode, string>

// Which bar opened the step-up toast, one letter, so a switcher label can stay short
// enough to read at a glance.
const REASON_TAGS = {
  clean: 'C',
  welcome: 'W',
} as const satisfies Record<StepUpReason, string>

// What the run took, in the switcher's own shorthand. An em dash for a run that took
// nothing, which is a variant worth having: the ordinary game over is the one most
// players see and the easiest to forget to look at.
const RANGE_LABEL = {
  today: 'TODAY',
  week: 'WEEK',
  ever: 'EVER',
} as const satisfies Record<Period, string>

// The mark the screen wears over its title — the same rule the overlay uses, repeated
// here so a label can be read without opening the screen it names.
const emblemFor = (screen: RecordScreen, mode: ScoredMode): string =>
  screen === 'crown'
    ? '👑'
    : screen === 'bird'
      ? mode === 'accuracy'
        ? '🦉'
        : '🦅'
      : '·'

// What is left under the title once the news has faded. Two medals rather than none, so
// the swap can be watched landing on something — the empty case has a variant of its own,
// because a slot closing is the one thing that moves the screen.
const MEDALS_KEPT: readonly Medal[] = [
  { mode: 'accuracy', difficulty: 'hard', period: 'week', rank: 2 },
  { mode: 'speed', difficulty: 'extreme', period: 'today', rank: 3 },
]

// A medal taken, and who by. `nickname` goes through the same shortening the line does,
// so a name too long for the slot is a case the gallery can actually show — pass one in
// to see it clipped rather than trusting that it would be.
const taken = (
  mode: ScoredMode,
  difficulty: Difficulty,
  period: MedalPeriod,
  had: 1 | 2 | 3,
  nickname: string | null,
): LostMedalNews => ({
  loss: { mode, difficulty, period, had, now: null },
  taker: nickname === null ? null : { userId: 'dev-rival', nickname },
})

// A night that cost three boards, which is what the sequence exists for.
//
// Already in the order `announcedLosses` would put it — all time, then the week, then the
// day — because the gallery hands this straight to the screen rather than through the hook
// that sorts it. The sorting itself is pinned in lib/lost-medals.test.ts; what is being
// looked at here is how three of them read one after another.
const BAD_NIGHT: readonly LostMedalNews[] = [
  taken('speed', 'extreme', 'ever', 1, 'PETR'),
  taken('accuracy', 'hard', 'week', 2, 'MARTIN'),
  taken('accuracy', 'easy', 'today', 3, 'ADELA'),
]

// The intro screen, with the medals taken off it while the app was closed.
//
// The sequence plays once and then hands the slot back, so it has already finished by the
// time a button is pressed twice — pick a different variant to see it again, which is what
// the NOTHING TAKEN row is there for as much as for the baseline it shows.
//
// The mode and difficulty pills do not move here: a variant is a render function with no
// state of its own, and this screen's selection lives in the machine it is normally wired
// to. The line being looked at is the same whichever board is picked.
const intro = (
  label: string,
  lostMedals: readonly LostMedalNews[],
  medals: readonly Medal[],
  // Which Extreme all-time boards this player holds, and so which mark the screen wears
  // over its title. Nobody by default — the mark is rare, and the ordinary intro is the
  // one most players see. The variants that pass something are there for the bubble it
  // opens; the screen reads this through a context, so it has to be provided rather than
  // passed in as a prop.
  champions: Champions = NO_CHAMPIONS,
): Variant => ({
  key: `intro-${label}`,
  label,
  render: (close) => (
    // Every door open — see EVERY_FEATURE.
    <FlagsProvider features={EVERY_FEATURE}>
      <ChampionsProvider value={champions}>
        <MenuOverlay
          gameMode="speed"
          difficulty="extreme"
          userId="dev"
          nickname="DONDA"
          // Nothing to open: the gallery renders this to be looked at, and the dialog
          // behind the card belongs to the screen above it rather than to this panel.
          onOpenChallenge={() => undefined}
          nextVote={[]}
          onOpenVote={() => undefined}
          onOpenVoteResults={() => undefined}
          onShare={() => undefined}
          bestScore={RUN.score}
          medals={medals}
          lostMedals={lostMedals}
          onLostMedalsSeen={noop}
          accountNotice={null}
          onAccountNotice={noop}
          achievementsEarned={12}
          achievementsLatest="flawlessTen"
          achievementsLoaded
          onOpenAchievements={close}
          onOpenMedals={close}
          onPlay={close}
          onPlayAdventure={close}
          onSetMode={noop}
          onSetDifficulty={noop}
          onOpenAdvanced={close}
          onAddNickname={close}
          onRestoreProfile={close}
          onHowToPlay={close}
          onCreateRoom={close}
          onOpenJoinRoom={close}
          onOpenAdmin={close}
        />
      </ChampionsProvider>
    </FlagsProvider>
  ),
})

const gameOver = (
  screen: RecordScreen,
  mode: ScoredMode,
  difficulty: Difficulty,
  record: Period | null,
  // Overrides the shared RUN mock — the one variant below with a struggled run needs
  // its own low hit count to show the step-down offer instead of the usual dare.
  run: Pick<typeof RUN, 'score' | 'hits' | 'strikes'> = RUN,
): Variant => ({
  key: `go-${screen}-${mode}-${difficulty}-${record ?? 'none'}-${run.hits}`,
  label: `${MODE_CODE[mode]} · ${DIFFICULTIES[difficulty].code.message ?? ''} · ${
    record === null ? '—' : RANGE_LABEL[record]
  } · ${emblemFor(screen, mode)}`,
  render: (close) => (
    <GameOverOverlay
      // Looked at, not played — no session behind it, and so no window to have shut.
      sessionId={null}
      sessionClosesAt={null}
      sessionBoard={null}
      windowShut={false}
      gameMode={mode}
      difficulty={difficulty}
      userId="dev"
      nickname="DONDA"
      score={run.score}
      hits={run.hits}
      sessionMedals={[]}
      gameTimeMs={RUN.gameTimeMs}
      strikes={run.strikes}
      record={record}
      screen={screen}
      titleWords={gameOverTitle(
        {
          screen,
          mode,
          medals: record === null ? [] : [record],
          podium: record !== null,
          personalBest: true,
          difficulty,
          score: run.score,
          hits: run.hits,
          strikes: run.strikes,
        },
        0,
      )}
      avgAccuracy={RUN.avgAccuracy}
      avgSpeed={RUN.avgSpeed}
      achievements={RUN.achievements}
      achievementStore={EMPTY_STORE}
      achievementFacts={FACTS}
      onPlayAgain={close}
      onChallenge={close}
      onMenu={close}
    />
  ),
})

// `tutorial` is a variant of the Trainee screen rather than a mode of its own — the same
// pause with the display options taken off it.
const paused = (mode: Mode, tutorial = false): Variant => ({
  key: `paused-${mode}${tutorial ? '-tutorial' : ''}`,
  label: tutorial ? 'TUT' : MODE_CODE[mode],
  render: (close) => (
    <PausedOverlay
      gameMode={mode}
      tutorial={tutorial}
      sessionClosesAt={null}
      sessionBoard={null}
      difficulty="hard"
      userId="dev"
      nickname="DONDA"
      score={RUN.score}
      hits={RUN.hits}
      gameTimeMs={RUN.gameTimeMs}
      strikes={RUN.strikes}
      avgAccuracy={RUN.avgAccuracy}
      avgSpeed={RUN.avgSpeed}
      // The same run the game-over stage shows, so the row can be compared on the two
      // screens that carry it.
      achievements={RUN.achievements}
      achievementStore={EMPTY_STORE}
      achievementFacts={FACTS}
      // The defaults, so the row shows a set corner and an empty one at once. Nothing
      // to change here: a variant is a render function with no state of its own.
      corners={DEFAULT_DIAL_CORNERS}
      onSelectCorner={() => undefined}
      // One of the three on, so the stack shows a ticked box and an empty one at once.
      showPar
      onTogglePar={() => undefined}
      showStats={false}
      onToggleStats={() => undefined}
      showRoute={false}
      onToggleRoute={() => undefined}
      playerClockMs={64000}
      onSetPlayerClock={() => undefined}
      onContinue={close}
      onRestart={close}
      onMenu={close}
      onOpenAdvanced={noop}
      onAddNickname={noop}
    />
  ),
})

// The weekly recap, one entry per week shape. The shape is what the prose is chosen by,
// so it is also the only axis worth a row of buttons: a sweep and a scattered week are
// different sentences, where two different sweeps are the same sentence twice.
//
// Each screen rolls its own week to fit the shape and carries NEW WEEK / REPHRASE, so a
// phrasing that only reads well on one set of facts has nowhere to hide.
const SHAPE_LABELS = {
  sweep: 'SWEEP',
  sweepBut: 'ALL BUT ONE',
  split: 'SPLIT',
  scattered: 'SCATTERED',
  quiet: 'QUIET',
  empty: 'EMPTY',
} as const satisfies Record<ShapeKind, string>

const recap = (kind: ShapeKind): Variant => ({
  key: `recap-${kind}`,
  label: SHAPE_LABELS[kind],
  render: (close) => <WeeklyRecapOverlay kind={kind} onDismiss={close} />,
})

// The **summary** a closed session leaves behind, as the launch popup would show it.
//
// Through `WhatsNewOverlay` rather than by rendering the card bare, exactly as `winnings`
// above does: the dialog is what decides the heading, the accent and the way out, and a
// preview that skipped it could not show a page whose title was wrong for it.
//
// Five cases, and they are the five the page actually has to answer rather than five sets
// of numbers: the player won it, the player is on the podium but not on top, the player is
// off it entirely, nobody scored at all, and the whole thing measured by the clock instead
// of by points.
const SUMMARY_PLACES = [
  {
    rank: 1,
    nickname: 'DONDA',
    score: 18400,
    timeMs: 9400,
    hits: 9,
    avgAccuracy: 92,
    avgSpeed: 71,
  },
  {
    rank: 2,
    nickname: 'MARGOT',
    score: 15120,
    timeMs: 11200,
    hits: 9,
    avgAccuracy: 64,
    avgSpeed: 88,
  },
  {
    rank: 3,
    nickname: 'KRISTYNA',
    score: 12050,
    timeMs: 12900,
    hits: 9,
    avgAccuracy: 41,
    avgSpeed: 55,
  },
] as const satisfies readonly SummaryPlace[]

const SUMMARY_CASES = {
  WON: {
    places: 3,
    mine: {
      rank: 1,
      score: 18400,
      timeMs: 9400,
      hits: 9,
      difficulty: 'hard',
      bonus: 18400,
    },
  },
  SILVER: {
    places: 3,
    mine: {
      rank: 2,
      score: 15120,
      timeMs: 11200,
      hits: 9,
      difficulty: 'hard',
      bonus: 7560,
    },
  },
  'OFF THE PODIUM': {
    places: 3,
    mine: { rank: 11, score: 4300, timeMs: 24100, hits: 9, difficulty: 'hard', bonus: 0 },
  },
  // A reader with no nickname: kept off the standings they played in, so no place of
  // their own and only their figure to print. The podium above them is still a podium —
  // a session with *nobody* on it never reaches a card at all, which is why there is no
  // variant for one. See the empty-podium rule in `summaryOwed`.
  'NO NICKNAME': {
    places: 3,
    mine: {
      rank: null,
      score: 4300,
      timeMs: 24100,
      hits: 9,
      difficulty: 'hard',
      bonus: 0,
    },
  },
} as const satisfies Record<string, { places: number; mine: SessionSummary['mine'] }>

// Nicknames are three to ten characters (`NICK_MAX`), and the podium has to hold both ends:
// the shortest, a long set, and ten in every place — the longest a pill can ever be asked to
// carry, in the largest type on the page.
const NAME_SETS = {
  SHORT: ['ABC', 'XYZ', 'JO1'],
  LONG: ['ALEXANDER', 'BARTHOLO', 'CHRISTIAN'],
  // Ten of the widest, accented: capitals that fill the box, with the diacritics a
  // Czech name carries, which are the glyphs a fallback font is most likely to draw wider.
  LONGEST: ['WÉMÁŽŠŘÝÚM', 'MÁŘÉŠŽÝÚÍW', 'ŽŠČŘÝÁÍÉWM'],
} as const

const summary = (
  label: keyof typeof SUMMARY_CASES,
  measure: Measure = 'score',
  names?: keyof typeof NAME_SETS,
): Variant => ({
  // Every axis the variant varies on, or two of them collide.
  key: `summary-${label}-${measure}-${names ?? 'default'}`,
  label: [label, measure === 'time' ? 'RACE' : null, names ?? null]
    .filter(isNotNull)
    .join(' · '),
  // The session dialog, which opens on the summary; the steps after it are the rating
  // variants' to look at.
  render: (close) => (
    <RatingOverlay
      summary={{
        sessionId: 'dev',
        modeId: challengeId('four-keys'),
        closesAt: 0,
        measure,
        places: SUMMARY_PLACES.slice(0, SUMMARY_CASES[label].places).map((place, i) => ({
          ...place,
          nickname:
            names === undefined
              ? place.nickname
              : (NAME_SETS[names][i] ?? place.nickname),
        })),
        players: 23,
        mine: SUMMARY_CASES[label].mine,
      }}
      onSend={() => {}}
      onRemark={() => {}}
      options={VOTE_PAIR}
      onVote={() => {}}
      onDismiss={close}
    />
  ),
})

// The **rating** dialog for one challenge, as it rises after that challenge's summary. One
// variant per challenge rather than one in all, because the keypad wears each challenge's
// own pair and the chosen key its full strength — a pale pair and a saturated one are the
// two ends worth comparing. SEND only closes: a mock that wrote a row would put a rating
// on the dev profile for a session called "dev", which the server refuses anyway.
const rating = (slug: string): Variant => ({
  key: `rating-${slug}`,
  label: slug.toUpperCase().replace(/-/g, ' '),
  render: (close) => (
    <RatingOverlay
      summary={{
        sessionId: 'dev',
        modeId: challengeId(slug),
        closesAt: 0,
        measure: 'score',
        places: SUMMARY_PLACES.slice(0, 3),
        players: 23,
        mine: SUMMARY_CASES.WON.mine,
      }}
      onSend={() => {}}
      onRemark={() => {}}
      options={VOTE_PAIR}
      onVote={() => {}}
      onDismiss={close}
    />
  ),
})

// The vote, as the intro's link opens it. Counts are held in state so a press shows the
// tally turning on and the pick moving, which is the whole of what the dialog does. The
// rating variants above carry the same pair, to reach the third step.
const VOTE_PAIR = [
  { sessionId: 's', modeId: challengeId('drift'), votes: 14, mine: false, canVote: true },
  {
    sessionId: 's',
    modeId: challengeId('one-key'),
    votes: 9,
    mine: false,
    canVote: true,
  },
]

function VoteDemo({ close }: { close: () => void }) {
  const [options, setOptions] = useState(VOTE_PAIR)
  return (
    <NextVoteDialog
      options={options}
      onVote={(id) => {
        setOptions(
          VOTE_PAIR.map((o) => ({
            ...o,
            mine: o.modeId === id,
            votes: o.votes + (o.modeId === id ? 1 : 0),
          })),
        )
      }}
      onDismiss={close}
    />
  )
}

const voteResults: Variant = {
  key: 'vote-results',
  label: 'VOTE RESULTS',
  render: (close) => (
    <NextVoteResultsDialog
      options={VOTE_PAIR.map((o, i) => ({ ...o, mine: i === 0 }))}
      onDismiss={close}
    />
  ),
}

const vote: Variant = {
  key: 'vote',
  label: 'VOTE',
  render: (close) => <VoteDemo close={close} />,
}

// The winnings card, as the launch popup would show it. Built from awards rather than from
// blocks directly, so what the gallery draws has been through the same grouping and
// ordering the real thing uses — a fixture that skipped that could not show a sorting bug.
const won = (
  mode: ScoredMode,
  difficulty: Difficulty,
  score: number,
  wonOn: string,
  period: Award['period'] = 'day',
  rank: Award['rank'] = 1,
): Award => ({ period, mode, difficulty, wonOn, score, rank })

const WINNINGS_CASES = {
  ONE: [won('speed', 'extreme', 31219, '2026-09-22')],
  // A day and the week it belongs to, which is the ordinary Monday: the same score pays
  // twice, at ×1 and then ×2.
  'DAY + WEEK': [
    won('speed', 'extreme', 31219, '2026-09-22'),
    won('speed', 'extreme', 31219, '2026-09-14', 'week'),
  ],
  // Several boards in one window, to see the biggest-first ordering inside a block.
  SWEEP: [
    won('speed', 'extreme', 31219, '2026-09-22'),
    won('accuracy', 'hard', 9404, '2026-09-22'),
    won('speed', 'easy', 6100, '2026-09-22'),
  ],
  // A player back after a week away — the case that would otherwise never be looked at.
  'CATCH UP': [
    won('speed', 'extreme', 31219, '2026-09-22'),
    won('accuracy', 'hard', 9404, '2026-09-21'),
    won('accuracy', 'extreme', 18800, '2026-09-19'),
    won('speed', 'hard', 12400, '2026-09-18'),
    won('speed', 'extreme', 29050, '2026-09-14', 'week'),
  ],
  // The whole podium of one day, which is the case the prose was hardest to get right:
  // three sentences, one per step, each naming its own step once.
  PODIUM: [
    won('speed', 'extreme', 31219, '2026-09-22'),
    won('accuracy', 'hard', 9404, '2026-09-22', 'day', 2),
    won('speed', 'easy', 6100, '2026-09-22', 'day', 3),
  ],
  // A step on its own, so the silver phrasings can be read without a win above them
  // carrying the sentence.
  'SECOND ONLY': [
    won('speed', 'extreme', 31219, '2026-09-22', 'day', 2),
    won('accuracy', 'hard', 9404, '2026-09-22', 'day', 2),
  ],
} as const satisfies Record<string, readonly Award[]>

// Drawn unaccepted, which is the state the player actually meets: the figure is an offer
// and the dialog's own button carries it. `onAccept` closes rather than writing anything —
// the gallery has no session to settle a reward under, and a card that moved a real
// watermark from here would pay a seeded player for a window nobody played.
const winnings = (label: keyof typeof WINNINGS_CASES): Variant => ({
  key: `winnings-${label}`,
  label,
  render: (close) => (
    <WhatsNewOverlay
      cards={[
        {
          kind: 'winnings',
          blocks: awardBlocks(WINNINGS_CASES[label]),
          accepted: false,
        },
      ]}
      onDismiss={close}
      onAccept={close}
    />
  ),
})

// The profile modal, against the players `supabase/seed.sql` creates. Not a mock: the
// overlay fetches its own profile, and pointing it at a real seeded id is what lets the
// gallery show the real RPC, the real fortune and the real winnings arithmetic rather than
// a hand-built object that would agree with itself no matter what the server did.
//
// Needs the local stack — `pnpm db:start && pnpm db:reset`. Against an empty or remote
// database these draw "this profile could not be loaded", which is itself a state worth
// having a button for.
//
// The ids are the seed's own. If the seed's players change, these go stale and say so
// loudly by failing to load.
const SEED_PLAYERS = {
  // Five days and a week — the fullest fortune the seed produces.
  ACE_9: '5eed0000-0000-0000-0000-000000000001',
  // Two days and a week, on two different boards.
  DOMINO: '5eed0000-0000-0000-0000-000000000002',
  // A single day, won once — and the fastest career in the seed, averaging past the
  // fast band, so their name runs all the way to the speed stop.
  VORTEX: '5eed0000-0000-0000-0000-000000000008',
  // Unremarkable at both factors. The case that decides whether a name coloured by a
  // career says anything at all: if the middle of the range reads as nothing, most
  // players see nothing.
  BLAZE: '5eed0000-0000-0000-0000-000000000004',
  // Has only ever played today, so has won nothing: the fortune is scored points alone and
  // the line under it promises winnings that are not there yet.
  PIXEL: '5eed0000-0000-0000-0000-000000000007',
} as const

// Who is doing the looking on each of the not-yours entries, so COMPARE WITH ME has a real
// career on both sides of its table. The fullest of the seeded players everywhere except on
// their own profile, where the second fullest stands in — a viewer who is also the viewed
// player is the `mine` entry, and these are the other one.
const GALLERY_VIEWER = {
  ACE_9: SEED_PLAYERS.DOMINO,
  DOMINO: SEED_PLAYERS.ACE_9,
  VORTEX: SEED_PLAYERS.ACE_9,
  BLAZE: SEED_PLAYERS.ACE_9,
  PIXEL: SEED_PLAYERS.ACE_9,
} as const satisfies Record<keyof typeof SEED_PLAYERS, string>

const profile = (
  name: keyof typeof SEED_PLAYERS,
  mine = false,
  // Which Extreme all-time boards this player holds, and so which mark the card wears
  // over their name. Nobody by default — a mark is rare, and the ordinary profile is the
  // one every entry below is about. The variants that pass something are there for the
  // bubble a tap on the mark opens, which says a different thing on your own card than on
  // somebody else's; like the intro, the card reads this through a context.
  champions: Champions = NO_CHAMPIONS,
): Variant => {
  const marks = playerMarks(SEED_PLAYERS[name], champions)
  const worn = isNonEmptyArray(marks) ? `${marks.join(' ')} ` : ''
  const who = mine ? `${name} · ME` : name
  return {
    key: `profile-${name}${mine ? '-me' : ''}${isNonEmptyArray(marks) ? '-marked' : ''}`,
    label: `${worn}${who}`,
    render: (close) => (
      <ChampionsProvider value={champions}>
        <ProfileVariant
          userId={SEED_PLAYERS[name]}
          // Viewing your own profile is the one thing this modal does differently — the
          // motto becomes editable — so it gets its own entry rather than being reasoned
          // about.
          //
          // Another seeded player when it is not yours, not a made-up id: COMPARE WITH ME
          // goes and fetches the viewer's own profile, and a viewer the database has never
          // heard of would put the compare table permanently in its error state here.
          // Whoever is being viewed cannot also be the viewer, or the modal would read as
          // your own.
          viewerId={mine ? SEED_PLAYERS[name] : GALLERY_VIEWER[name]}
          onClose={close}
        />
      </ChampionsProvider>
    ),
  }
}

// The answer to a message, as the launch dialog would show it. What varies is the shape
// of the two texts in the card — a sentence, a couple of bullets, or an answer long enough
// to scroll — and whether the message being answered came back with it at all.
//
// Worth a row of buttons because this is the one dialog nobody can summon on purpose: it
// needs a row in `feedback` with an answer written by hand, an unseen stamp, and a build
// gate that lets it through. Seeing the card normally means writing yourself a message and
// answering it in the database.
//
// A fixed date rather than the clock's: the line above the quote is part of what is being
// looked at, and a date that moves between two runs cannot be compared.
const SENT_AT = '2026-09-23T18:42:11.000Z'

const QUOTE: FeedbackQuote = {
  message:
    'Speed on extreme is great but the strip at the bottom keeps flashing a score I never got. Maybe it is the streak?',
  sentAt: SENT_AT,
}

// The longest message a player can send — MAX_FEEDBACK_LENGTH, 800 characters — so the
// three-line clamp above the answer has something to clamp. A quote that fitted would
// prove nothing about the case that does not.
const LONG_QUOTE: FeedbackQuote = {
  message:
    'I have been playing since the first week and I want to say the speed mode on extreme is the best thing in the app, but I keep running into the same thing and I am not sure whether it is a bug or whether I am reading the screen wrong. When I miss a target and the strike lands, the counter under the grid carries on for a beat as if the streak were still going, and then it snaps back to zero. The score in the top bar does not do this, only the strip. It happens most when I am dialling fast, which is most of the time on extreme, so it might be that the strip is simply a frame behind everything else and I am seeing the old number. It is not stopping me playing and honestly I only noticed because I was trying to beat my own best on the week board and kept glancing down. Thank you for making this, it is the only game on my phone.',
  sentAt: SENT_AT,
}

// The ordinary reply: one sentence, because most answers are one sentence.
const SHORT_ANSWER =
  'Fixed in this build — the strip was a frame behind the strike. Thanks for writing in.'

// The shape a longer answer should take rather than a wall of prose, and the one that
// shows the accent: the bullets and the bold both take the mode colour.
const BULLET_ANSWER = `Good catch, and it was two things rather than one:

- The streak counter kept counting for a frame after a strike landed.
- The strip underneath redrew a beat behind the top bar, so you saw the old number twice.

**Both are in this build.** If the count still drifts, send another one — the game state comes with it and that is what found this.`

// Long enough to scroll inside the card's 85% cap, with a heading and a rule in it, so
// what is being looked at is the scrolling answer against the quote that stays put.
const LONG_ANSWER = `Thank you — this one took a while to find and your message is what found it.

## What was happening

The strip under the grid reads the run's streak, and the streak was being cleared one frame later than the strike that clears it. On easy that frame passes before your eye gets there. On extreme, dialling as fast as you were, it lands right under the number you were watching.

- The counter is cleared with the strike now, in the same tick.
- The strip redraws from the same figures as the top bar, so the two cannot disagree again.

---

## What it does not change

Your scores stand. Nothing about scoring moved — the streak the score was paid on was always the right one, it was only the number on screen that lagged.

One more thing, since you mentioned the week board: the strip shows your best for the board you are on, so on extreme it will not follow you to hard. That is deliberate, not the same bug wearing another coat.

Keep them coming.`

const reply = (
  label: string,
  answer: string,
  quote: FeedbackQuote | null,
  // The card wears the mode colour of the run behind it, which is why two of the entries
  // below differ in nothing else.
  mode: Mode = 'accuracy',
): Variant => ({
  key: `reply-${label}`,
  label,
  render: (close) => (
    <FeedbackReplyOverlay
      gameMode={mode}
      answer={answer}
      quote={quote}
      onDismiss={close}
    />
  ),
})

// One cell of the name-length × score-length grid. Every combination rather than a
// switcher, because the two axes fail differently — a long name is cut to fit, a long
// number is not — and it is the pairs that are worth looking at: the row has to hold a
// six-figure record with a sixteen-character name beside it.
const strip = (names: NameLength, scores: ScoreLength): Variant => ({
  key: `strip-${names}-${scores}`,
  label: `${NAME_TAG[names]} · ${SCORE_TAG[scores]}`,
  render: (close) => <ScoreStripVariant names={names} scores={scores} onClose={close} />,
})

// One state of the challenge card. Four buttons rather than a switcher, because none of
// the four can be asked for on demand in the real app: a window is open or it is not,
// somebody has played it or nobody has, and the last minute of a day-long window comes
// round once a day. See dev/challenge-card-variant.tsx for the sessions behind them.
const challengeCard = (which: ChallengeCase): Variant => ({
  key: `challenge-${which}`,
  label: CHALLENGE_TAG[which],
  render: (close) => <ChallengeCardVariant which={which} onClose={close} />,
})

// The screens, in the order they are met in the app: the splash, then the intro, then a
// run's endings, then the things reached from a menu.
const SCREENS: Section[] = [
  {
    // First in the list because it is first on screen. Two of them, because half of what
    // this screen is is a sequence: HELD is the finished picture, standing still for as
    // long as it is looked at — the same still frame the install popup is shown over —
    // and PLAY runs the whole thing through and closes itself on the way out.
    title: 'SPLASH',
    items: [
      {
        key: 'splash-held',
        label: 'HELD',
        render: (close) => (
          <SplashScreen
            onDone={close}
            onExit={noop}
            hold
            ready
            onIntroDone={noop}
            rest={false}
          />
        ),
      },
      {
        key: 'splash-play',
        label: 'PLAY',
        render: (close) => (
          <SplashScreen
            onDone={close}
            onExit={noop}
            hold={false}
            ready
            onIntroDone={noop}
            rest={false}
          />
        ),
      },
      {
        key: 'splash-rest',
        label: 'SUNDAY',
        render: (close) => (
          <SplashScreen onDone={close} onExit={noop} hold ready onIntroDone={noop} rest />
        ),
      },
    ],
  },
  {
    // Second, the way it is second on screen. Only the medal line differs between these:
    // how many were taken changes whether it is a line or a sequence, the metal and the
    // board change what each one says, and whether anything is left underneath changes
    // what the screen does once the last of them has gone.
    title: 'INTRO',
    items: [
      intro('NOTHING TAKEN', [], MEDALS_KEPT),
      intro('ONE', [taken('speed', 'extreme', 'ever', 1, 'PETR')], MEDALS_KEPT),
      // Two boards, which is the shortest thing that is a sequence rather than a line:
      // the second has to arrive as the next sentence and not as a flicker.
      intro('TWO', BAD_NIGHT.slice(0, 2), MEDALS_KEPT),
      // The full three: the all-time gold, then the week, then the day.
      intro('THREE', BAD_NIGHT, MEDALS_KEPT),
      // A name past the ten the line shortens to, which is where it starts to crowd the
      // words around it.
      intro(
        'LONG NAME',
        [taken('speed', 'hard', 'week', 1, 'NEPORAZITELNY')],
        MEDALS_KEPT,
      ),
      // A board that would not say who has it. The medal is gone either way, so the line
      // has to run without a name — see takerOf.
      intro('NO NAME', [taken('accuracy', 'extreme', 'ever', 2, null)], MEDALS_KEPT),
      // Everything they had, so the slot closes behind the sequence instead of filling.
      intro('CLEANED OUT', BAD_NIGHT, []),
    ],
  },
  {
    // The same screen again, worn by the three players who have taken an Extreme all-time
    // board. A section of its own rather than three more rows under INTRO: those are all
    // about the medal line and read as one set, and the mark is a different part of the
    // screen with a different thing to look at — tap the emoji over the greeting and the
    // bubble it opens is what these are here for.
    //
    // Nothing is taken in any of them. The mark and the loss sequence both live at the
    // top of the screen, and a variant running both at once would be two things moving
    // over each other.
    title: 'INTRO · MARK',
    items: [
      // One bird each, which is every standing on its own.
      intro('OWL', [], MEDALS_KEPT, { accuracy: 'dev', speed: null, challenge: null }),
      intro('EAGLE', [], MEDALS_KEPT, { accuracy: null, speed: 'dev', challenge: null }),
      intro('PHOENIX', [], MEDALS_KEPT, {
        accuracy: null,
        speed: null,
        challenge: 'dev',
      }),
      // Two of the three, which is the case `playerMarks` returns a list for — and the
      // one that has to be looked at, since it is where the space between two marks
      // either reads or does not. Both pairings, because the second has the phoenix in
      // it and the phoenix is a ZWJ sequence that falls back to two glyphs on an older
      // OS: next to a bird, that fallback is the thing worth catching.
      intro('OWL + EAGLE', [], MEDALS_KEPT, {
        accuracy: 'dev',
        speed: 'dev',
        challenge: null,
      }),
      intro('EAGLE + PHOENIX', [], MEDALS_KEPT, {
        accuracy: null,
        speed: 'dev',
        challenge: 'dev',
      }),
      // All three, which is the crown — and the birds give way to it rather than standing
      // beside it, so this draws one mark and not four.
      intro('CROWN', [], MEDALS_KEPT, {
        accuracy: 'dev',
        speed: 'dev',
        challenge: 'dev',
      }),
      // The last is not a screen of its own — it is the app's. The six above are built
      // from fixtures and answer "does the mark look right over the title"; this one pins
      // the phoenix on the real signed-in player, so it shows up everywhere their name
      // does: the leaderboard, the score strip, a room, their profile, the medal lines.
      // That spread is what a mocked intro cannot show, and it is where the singular mark
      // was still hiding on four surfaces.
      //
      // A toggle — press it again to take it off. Nothing is published and no session
      // changes hands, so a reload puts the real winner back either way.
      {
        key: 'mark-phoenix-live',
        label: 'PIN IT ON ME',
        run: togglePhoenix,
      } satisfies Action,
    ],
  },
  {
    // The first row of the ALONE panel, which the real intro only draws on the days a
    // session is open — so this is the one place every state of it can be looked at.
    // Beside the intro rather than inside it, for the reason INTRO · MARK is: it is a
    // different part of the screen with a different thing to look at.
    title: 'CHALLENGE CARD',
    items: [
      challengeCard('leader'),
      challengeCard('fresh'),
      challengeCard('last-minute'),
      challengeCard('teaser'),
    ],
  },
  {
    // The one row of the game screen drawn from other people's data, and so the one that
    // breaks on theirs. Each button is a name length and a score length, in that order.
    title: 'SCORE STRIP · NAME · SCORE',
    items: [
      strip('short', 'three'),
      strip('short', 'five'),
      strip('short', 'six'),
      strip('long', 'three'),
      strip('long', 'five'),
      strip('long', 'six'),
    ],
  },
  {
    // Read down the column: no record, then each period, then the all-time ladder from
    // a tinted screen to a painted one to a reign.
    title: 'GAME OVER',
    items: [
      gameOver('plain', 'accuracy', 'hard', null),
      gameOver('plain', 'accuracy', 'hard', 'today'),
      gameOver('plain', 'accuracy', 'hard', 'week'),
      gameOver('plain', 'speed', 'easy', 'today'),
      gameOver('wash', 'accuracy', 'hard', 'ever'),
      gameOver('wash', 'speed', 'easy', 'ever'),
      gameOver('bird', 'accuracy', 'extreme', 'ever'),
      gameOver('bird', 'speed', 'extreme', 'ever'),
      gameOver('crown', 'accuracy', 'extreme', 'ever'),
      gameOver('crown', 'speed', 'extreme', 'ever'),
      // The step-down offer: a handful of hits and no streak, well under the
      // struggle bar — see struggledRun in lib/next-challenge.ts.
      gameOver('plain', 'accuracy', 'extreme', null, { score: 210, hits: 1, strikes: 0 }),
    ],
  },
  {
    title: 'PAUSE',
    items: [
      paused('accuracy'),
      paused('speed'),
      paused('trainee'),
      paused('trainee', true),
    ],
  },
  {
    title: 'GUIDE',
    items: [
      {
        key: 'how-to-play',
        label: 'HOW TO PLAY',
        // Every door open for the same reason the intro entry is: the multiplayer
        // chapter is a page of this guide and the gallery is where it gets looked at.
        render: (close) => (
          <FlagsProvider features={EVERY_FEATURE}>
            <HowToPlayOverlay onClose={close} onTryTutorial={close} />
          </FlagsProvider>
        ),
      },
    ],
  },
  {
    // Where winnings actually surface: folded into FORTUNE, under the line that says so.
    title: 'PROFILE',
    items: [
      profile('ACE_9'),
      profile('ACE_9', true),
      // The crown on your own card and the owl on somebody else's — the two voices the
      // mark's bubble speaks in, which is the only thing about it that is not the same
      // component the intro crowns its title with.
      profile('ACE_9', true, {
        accuracy: SEED_PLAYERS.ACE_9,
        speed: SEED_PLAYERS.ACE_9,
        challenge: null,
      }),
      profile('DOMINO', false, {
        accuracy: SEED_PLAYERS.DOMINO,
        speed: null,
        challenge: SEED_PLAYERS.DOMINO,
      }),
      profile('DOMINO'),
      profile('VORTEX'),
      profile('BLAZE'),
      profile('PIXEL'),
    ],
  },
  {
    // First of the three launch dialogs, so first of the three here. Read down the
    // column: the ordinary sentence, then the two longer shapes, then the two halves
    // that can be missing or oversized, then the same answer in the other two modes.
    title: 'FEEDBACK REPLY',
    items: [
      reply('SHORT', SHORT_ANSWER, QUOTE),
      reply('BULLETS', BULLET_ANSWER, QUOTE),
      reply('LONG', LONG_ANSWER, QUOTE),
      // A message at the 800-character cap, clamped to three lines above a short answer.
      reply('LONG QUOTE', SHORT_ANSWER, LONG_QUOTE),
      // A database without the quote migration — see FeedbackReply.quote. The answer
      // starts at the top of the card and nothing is left where the quote was.
      reply('NO QUOTE', BULLET_ANSWER, null),
      reply(MODE_CODE.speed, BULLET_ANSWER, QUOTE, 'speed'),
      reply(MODE_CODE.trainee, BULLET_ANSWER, QUOTE, 'trainee'),
    ],
  },
  {
    title: 'WINNINGS',
    items: [
      winnings('ONE'),
      winnings('DAY + WEEK'),
      winnings('SWEEP'),
      winnings('CATCH UP'),
      winnings('PODIUM'),
      winnings('SECOND ONLY'),
    ],
  },
  {
    // Read down the column: from the player on top to a player with no name to show,
    // then the same page measured by the clock, the same page with a session to point
    // at, and finally the real one.
    title: 'SESSION SUMMARY',
    items: [
      summary('WON'),
      summary('SILVER'),
      summary('OFF THE PODIUM'),
      summary('NO NICKNAME'),
      summary('WON', 'time'),
      summary('WON', 'score', 'SHORT'),
      summary('WON', 'score', 'LONG'),
      summary('WON', 'score', 'LONGEST'),
      summary('SILVER', 'score', 'LONGEST'),
      // The seventh is not a page of its own — it is the app's. The six above are built
      // from fixtures and answer "does it look right"; this one asks the real hook to go
      // and fetch a real summary and put the real dialog up, which answers "does it
      // *arrive*". That half has no mock and is the half that has actually broken.
      //
      // Ignores the watermark, so a summary already told is still worth a look. Needs a
      // closed session this profile scored on; with none, nothing appears, which is
      // itself the right answer and worth being able to see.
      {
        key: 'summary-live',
        label: 'ASK THE SERVER',
        run: requestSummary,
      } satisfies Action,
    ],
  },
  {
    // The dialog after a session's summary. FOUR KEYS is the pale pair, ONE KEY and
    // DRIFT the saturated ones; press a key to see the chosen state, 😣 and 😍 included.
    title: 'RATING',
    items: [
      rating('four-keys'),
      rating('drift'),
      rating('one-key'),
      rating('habit'),
      vote,
      voteResults,
    ],
  },
  {
    // Read down the column: from one player taking everything to nobody taking anything.
    title: 'WEEKLY RECAP',
    items: [
      recap('sweep'),
      recap('sweepBut'),
      recap('split'),
      recap('scattered'),
      recap('quiet'),
      recap('empty'),
    ],
  },
  {
    // The ask before session recording starts. Both answers only close: the real card
    // writes the player's stored answer, which a mock must not do to the dev profile.
    title: 'REPLAY CONSENT',
    items: [
      {
        key: 'replay-consent',
        label: 'CARD',
        render: (close) => (
          <ReplayConsentOverlay onAllow={close} onDecline={close} onDismiss={close} />
        ),
      },
    ],
  },
  {
    // The offer itself, which is a screen and waits to be answered, and the dialog the
    // tutorial asks it through. Its toast is the third way in and lives under EFFECTS —
    // it slides in over a live run, which is a different thing to look at and a
    // different thing to look for.
    title: 'STEP UP',
    items: [
      {
        key: 'step-up',
        label: 'OVERLAY',
        render: (close) => (
          <StepUpOverlay
            gameMode={STEP_UP_BOARD.mode}
            difficulty={STEP_UP_BOARD.difficulty}
            onStart={close}
            onOtherMode={close}
          />
        ),
      },
      {
        key: 'tutorial-done',
        label: 'TUTORIAL DONE',
        render: (close) => (
          <TutorialDoneModal
            mode={STEP_UP_BOARD.mode}
            onAccept={close}
            onDismiss={close}
          />
        ),
      },
    ],
  },
]

// The moments: short things that play over the app and end on their own. Split out from
// the screens because the difference decides how they are used — a screen is put up and
// studied, one of these is fired and fired again, and half of them are over before a
// hand is back on the mouse.
const EFFECTS: Section[] = [
  {
    // Every opener against every invitation, so the pairing that reads worst is the one
    // being looked at rather than the one nobody rolled. Both pools: the clean-run offer
    // praises the player, the welcome one only counts targets, and they have to sit next
    // to the same invitations without either reading oddly.
    title: 'STEP UP TOAST',
    items: STEP_UP_REASONS.flatMap((reason) =>
      openerPool(reason).flatMap((opener, o) =>
        invitePool().map((invite, i) => ({
          key: `step-up-toast-${reason}-${o}-${i}`,
          label: `${REASON_TAGS[reason]}${o + 1}${String.fromCharCode(97 + i)}`,
          render: (close: () => void) => (
            <StepUpToast
              opener={opener}
              invite={invite}
              mode={STEP_UP_BOARD.mode}
              onPress={close}
              onDismiss={close}
            />
          ),
        })),
      ),
    ),
  },
  {
    // The only thing in the gallery that is tapped over and over: every entry here is
    // under a quarter of a second, and a strike needs a live multiplier to see in a real
    // run — which for a challenge means a route through every key, on a window that is
    // open. Every mode, because what each one fires is the point: Speed twice, since
    // sharing one burst between two targets is the case the rounds are dealt for, and
    // the challenge twice for the same reason.
    title: 'HIT',
    items: [
      {
        key: 'strike-trainee',
        label: 'TRAINEE SYNC',
        render: (close: () => void) => (
          <StrikeVariant mode="trainee" targets={1} onClose={close} />
        ),
      },
      {
        key: 'strike-accuracy',
        label: 'ACCURACY SNIPER',
        render: (close: () => void) => (
          <StrikeVariant mode="accuracy" targets={1} onClose={close} />
        ),
      },
      {
        key: 'strike-speed',
        label: 'SPEED BURST',
        render: (close: () => void) => (
          <StrikeVariant mode="speed" targets={1} onClose={close} />
        ),
      },
      {
        key: 'strike-speed-two',
        label: 'SPEED · TWO',
        render: (close: () => void) => (
          <StrikeVariant mode="speed" targets={2} onClose={close} />
        ),
      },
      {
        key: 'strike-accuracy-two',
        label: 'ACCURACY · TWO',
        render: (close: () => void) => (
          <StrikeVariant mode="accuracy" targets={2} onClose={close} />
        ),
      },
      {
        // The one shot that does not leave from the sum row, so the one entry here with
        // a dial on the stage: every key catching fire at once.
        key: 'strike-challenge',
        label: 'CHALLENGE FLAME',
        render: (close: () => void) => (
          <StrikeVariant mode={challengeId('four-keys')} targets={1} onClose={close} />
        ),
      },
      {
        key: 'strike-challenge-two',
        label: 'CHALLENGE · TWO',
        render: (close: () => void) => (
          <StrikeVariant mode={challengeId('four-keys')} targets={2} onClose={close} />
        ),
      },
    ],
  },
]

// ── The announcement bar ────────────────────────────────────────────────────────
//
// Buttons rather than screens. The bar lives inside the game screen and is driven by a
// hook, so these ask the running app for a line instead of drawing one over it — which is
// the only way to see the wipe, the queue and the celebration that come with it.
//
// Mid-run only: the bar is the best-scores strip wearing another coat, and off a run
// there is no strip on screen to take over. A press made anywhere else is dropped rather
// than kept waiting, so nothing fires into a run that did not ask for it. That condition
// is why these are a tier of their own with it written in the heading, and why they sit
// at the bottom: they are the only entries in the gallery that can be pressed and do
// nothing, and the reason has to be in view before the press rather than after it.

// One rival for all of their news, short enough to leave the words around it room.
const RIVAL_NAME = 'PETR'

// A roll per press, the way a run takes one: the pools carry three or four wordings each
// and a fixed roll would only ever show the first.
const roll = (id: AnnouncementId, name?: string): Announcement =>
  announcementFor(id, Math.random(), name)

const line = (id: AnnouncementId, label: string, name?: string): Action => ({
  key: `announce-${id}`,
  label,
  run: () => {
    requestAnnouncements([roll(id, name)])
  },
})

// The achievement is chosen at the press rather than in this list, so LONGEST is the
// longest title in whichever language the app is currently in.
const unlock = (key: string, label: string, pick: () => AchievementId): Action => ({
  key: `announce-achievement-${key}`,
  label,
  run: () => {
    requestAnnouncements([achievementAnnouncement(pick(), Math.random())])
  },
})

// One button, one id, one label — the three lists below are the ids the bar can be asked
// for, and the sections and the bursts are both built from them so neither can name a
// line the other does not have.
type Line = { id: AnnouncementId; label: string }

// Your own, in the ladder's own order: the personal best, then the three boards biggest
// last, then the two openings. Each one plays a different celebration.
const YOURS: readonly Line[] = [
  { id: 'record', label: 'BEST' },
  { id: 'today', label: 'TODAY' },
  { id: 'week', label: 'WEEK' },
  { id: 'ever', label: 'EVER' },
  { id: 'todayFirst', label: 'TODAY 1ST' },
  { id: 'weekFirst', label: 'WEEK 1ST' },
]

// Someone else pulling ahead of you. News, and plays nothing at all.
const RAISED: readonly Line[] = [
  { id: 'todayRaised', label: 'TODAY UP' },
  { id: 'weekRaised', label: 'WEEK UP' },
  { id: 'everRaised', label: 'EVER UP' },
]

// The same boards taken off you. Each plays the jump run backwards.
const LOST: readonly Line[] = [
  { id: 'todayLost', label: 'TODAY LOST' },
  { id: 'weekLost', label: 'WEEK LOST' },
  { id: 'everLost', label: 'EVER LOST' },
]

const rolls = (lines: readonly Line[], name?: string): Announcement[] =>
  lines.map(({ id }) => roll(id, name))

// Several lines from one press, which is the only way to see the part of the bar that a
// single line cannot show: the queue. A run hands it a backlog — two records crossed on
// consecutive hits, an achievement unlocked by the hit that broke a board — and what
// matters then is not the message but the joins between messages: each one's own way in,
// its five seconds, its wipe, and the gap before the next is allowed to start. Pressing
// two buttons quickly builds a queue too, but not a repeatable one.
const burst = (label: string, build: () => readonly Announcement[]): Action => ({
  key: `announce-burst-${label}`,
  label,
  run: () => {
    requestAnnouncements(build())
  },
})

const titleLength = (id: AchievementId): number => i18n._(achievement(id).title).length

const longestTitle = (): AchievementId =>
  ACHIEVEMENT_IDS.reduce((longest, id) =>
    titleLength(id) > titleLength(longest) ? id : longest,
  )

const ANNOUNCE: Section[] = [
  {
    title: 'ANNOUNCE · YOURS',
    items: YOURS.map(({ id, label }) => line(id, label)),
  },
  {
    // Someone else's, raised first and then taken.
    title: 'ANNOUNCE · RIVAL',
    items: [...RAISED, ...LOST].map(({ id, label }) => line(id, label, RIVAL_NAME)),
  },
  {
    // Both carry the achievement itself, so tapping the bar opens its card the way a real
    // unlock does. LONGEST is what the bar's 40 characters were measured against.
    title: 'ANNOUNCE · EARNED',
    items: [
      unlock('typical', 'TYPICAL', () => 'firstHit'),
      unlock('longest', 'LONGEST', longestTitle),
    ],
  },
  {
    // Read down the row: a plausible run, then the whole of your own ladder, then three
    // that undo themselves, then the three kinds against each other, then everything the
    // three sections above can ask for — around a minute and a half of bar, which is the
    // case that says whether the queue drains cleanly or drifts.
    title: 'ANNOUNCE · IN A ROW',
    items: [
      // What a good run actually crosses in its first handful of hits: the personal best
      // and then the two smaller boards, back to back, three celebrations deep.
      burst('YOURS ×3', () => rolls(YOURS.slice(0, 3))),
      burst('LADDER ×6', () => rolls(YOURS)),
      // Three losses running, each one playing the jump backwards — the heaviest thing
      // the bar does, three times with nothing in between but the wipes.
      burst('LOST ×3', () => rolls(LOST, RIVAL_NAME)),
      // One of each kind, in the ladder's order. All three arrive `own: false` from here,
      // so what is being looked at is the order this list is in rather than the sorting —
      // that lives in lib/announcement-queue.ts and is pinned by its own tests.
      burst('MIXED', () => [
        roll('ever'),
        achievementAnnouncement('flawlessTen', Math.random()),
        roll('weekRaised', RIVAL_NAME),
      ]),
      burst('ALL', () => [
        ...rolls(YOURS),
        ...rolls([...RAISED, ...LOST], RIVAL_NAME),
        achievementAnnouncement(longestTitle(), Math.random()),
      ]),
    ],
  },
]

// ── The picker ──────────────────────────────────────────────────────────────────
//
// Three tiers, cut by what a press does rather than by where the thing sits in the app.
// Where it sits is already in its section heading; what is nowhere else is whether
// pressing it puts something up that stays, plays something that takes itself away, or
// asks the running game for a line. Only the last kind can be pressed to no effect at
// all, so it goes at the bottom with its condition in the heading rather than in a
// footnote underneath it.
// The one thing in here that changes what the app is doing rather than what it is showing.
//
// It has a tier of its own because the cut between the other three is what a press leaves
// behind — a screen that stays, a moment that goes, a line for the bar — and this leaves a
// game in progress. Nothing to close, and nothing that takes itself away: the run is the
// app now, and the way out of it is the way out of any run.
const RUNS: Section[] = [
  {
    // The tutorial has no entry on the intro, and its own opening only happens on a device
    // with nothing on it — so without this, seeing the lesson means clearing storage.
    title: 'TUTORIAL',
    items: [
      {
        key: 'run-tutorial',
        label: 'RUN THE LESSON',
        run: requestTutorial,
      } satisfies Action,
    ],
  },
]

const TIERS: Tier[] = [
  { title: 'SCREENS', sections: SCREENS },
  { title: 'EFFECTS', sections: EFFECTS },
  { title: 'BAR', note: 'MID-RUN ONLY', sections: ANNOUNCE },
  { title: 'RUN', note: 'REPLACES THE RUN', sections: RUNS },
]

const ALL_SECTIONS = TIERS.flatMap((tier) => tier.sections)

// Only the screens. An action leaves nothing behind for the stage to hold, so it can
// never be what is on show.
const ALL_VARIANTS = ALL_SECTIONS.flatMap((section) => section.items).filter(isVariant)

type Result = { section: string; entry: Entry }

// Matched against the heading and the label together, so a query can come at an entry
// from either end: `crown` reaches it by its own name, `game over` by the section it is
// one of eleven in. Which matters more than it sounds — half the labels in here are only
// meaningful under their heading, and `TWO` on its own is not a searchable word.
const matching = (query: string): Result[] => {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return []
  return ALL_SECTIONS.flatMap((section) =>
    section.items
      .filter((entry) => `${section.title} ${entry.label}`.toLowerCase().includes(needle))
      .map((entry) => ({ section: section.title, entry })),
  )
}

// Renders inside the app — within the frame on desktop, and within the providers the
// overlays read from.
export function GalleryStage() {
  const shown = useShown()
  const variant = ALL_VARIANTS.find((v) => v.key === shown) ?? null
  if (variant === null) return null

  // Stacked above the app's own overlays, which are absolute and opaque. Set here
  // rather than on a wrapper at the call site: this view exists only while a screen is
  // chosen, where a wrapper would sit over the app for the whole of a dev run.
  return (
    <View className="absolute inset-0" style={{ zIndex: 100 }}>
      {variant.render(() => {
        show(null)
      })}
    </View>
  )
}

// Renders outside the frame, on the desk, on desktop only. Never over the app: the
// point is to look at a screen unobstructed while choosing the next one.
//
// The one column every dev tool lives in. The adventure tools had a second one of their own
// beside it until they moved in as a section of this list — see dev/adventure-section.tsx.
//
// Scrolls vertically, and keeps its scrollbar: an earlier version scrolled sideways with
// the indicator hidden, which on a desktop reads as a dead strip — there is nothing to
// grab and a wheel does not move it.
export function GallerySwitcher() {
  const shown = useShown()
  const open = useOpenSection()
  // Local rather than in the store: the fold and the chosen screen are worth carrying
  // across a reload, a half-typed query is not.
  const [query, setQuery] = useState('')

  const results = matching(query)
  const searching = query.trim().length > 0

  const press = ({ section, entry }: Result) => {
    if (isVariant(entry)) {
      show(entry.key, section)
      return
    }
    // Whatever is on show is closed on the way, since the bar these fire into is at the
    // top of the screen behind it.
    show(null, section)
    entry.run()
  }

  return (
    <View className="h-full w-64 border-r border-muted bg-surface">
      <View className="flex-1 overflow-hidden">
        <GallerySearch query={query} matches={results.length} onChange={setQuery} />

        <ScrollView contentContainerStyle={{ padding: 8, gap: 10 }}>
          {searching && results.length === 0 && (
            <Text
              selectable={false}
              className="font-mono text-[11px] font-bold tracking-[1px] text-dim"
            >
              NOTHING
            </Text>
          )}

          {/* A query takes the tiers and the folds off entirely. The grouping is there to
              make ninety entries findable, and once a search has narrowed them to five
              it is only depth to click through — so the results come flat, each wearing
              the heading it lost. */}
          {searching && (
            <View className="flex-row flex-wrap gap-1.5">
              {results.map((result) => (
                <GalleryButton
                  key={result.entry.key}
                  label={result.entry.label}
                  hint={result.section}
                  selected={result.entry.key === shown}
                  onPress={() => {
                    press(result)
                  }}
                />
              ))}
            </View>
          )}

          {!searching &&
            TIERS.map((tier) => (
              <View key={tier.title} className="gap-1.5">
                <View className="flex-row items-baseline gap-1.5 border-b border-muted pb-1">
                  <Text
                    selectable={false}
                    className="font-mono text-[12px] font-black tracking-[2px] text-primary"
                  >
                    {tier.title}
                  </Text>
                  {tier.note !== undefined && (
                    <Text
                      selectable={false}
                      className="font-mono text-[9px] font-bold tracking-[1px] text-dim"
                    >
                      {tier.note}
                    </Text>
                  )}
                </View>

                {tier.sections.map((section) => (
                  <GallerySection
                    key={section.title}
                    title={section.title}
                    items={section.items}
                    open={section.title === open}
                    shown={shown}
                    onToggle={() => {
                      openSection(section.title === open ? null : section.title)
                    }}
                    onPress={(entry) => {
                      press({ section: section.title, entry })
                    }}
                  />
                ))}
              </View>
            ))}

          {/* Last in the list and under the same gate as the tiers: it is the only section
              that is about the run rather than about what to put on screen, and a query
              takes the grouping off entirely — there is nothing in here for it to match. */}
          {!searching && <AdventureSection />}
        </ScrollView>

        {/* Outside the scroller, so the way back to the app is always reachable however
            far down the list has been pushed. */}
        <Pressable
          onPress={() => {
            show(null)
          }}
          className="border-t border-muted px-3 py-2"
        >
          <Text
            selectable={false}
            className="font-mono text-[11px] font-bold tracking-[1px] text-dim"
          >
            CLOSE
          </Text>
        </Pressable>
      </View>
    </View>
  )
}
