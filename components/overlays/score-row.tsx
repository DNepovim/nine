import { useLingui } from '@lingui/react/macro'
import { isNonEmptyArray, isNonEmptyString } from 'narrowland'
import { Text, View } from 'react-native'

import { GradientName } from '@/components/gradient-name'
import {
  RANK_COLUMN,
  RANKED_COLUMN,
  SCORE_COLUMN,
} from '@/components/overlays/score-columns'
import { MarkRow } from '@/components/player-mark'
import { TrackedPressable } from '@/components/tracked-pressable'
import { ON_GOLD_LABEL_SHADOW } from '@/constants/theme'
import { GLYPH, READOUT, TYPE } from '@/constants/typography'
import { useOpenProfile } from '@/hooks/use-profile-modal'
import type { PlayerMark } from '@/lib/champions'
import { cn } from '@/lib/cn'
import { rankEmoji, rankMark } from '@/lib/rank-emoji'
import type { RankMark } from '@/lib/rank-emoji'
import { sessionFigure } from '@/lib/session-figure'
import { ageOf } from '@/lib/time-ago'
import type { Measure } from '@/modes'

// A fixed line height on all three keeps a row the same height whichever mark it
// shows — the board's five rows would otherwise stand taller than the player's own row
// below the cut. The sizes differ because the glyphs do: a numeral is small, a medal
// needs more room than the numeral it replaces, and the potato and the pig fill their
// box where a medal leaves a margin, so they take a notch less to weigh the same.
// A mark beside a board row's name: the size the emoji used to be set at (`GLYPH['2xs']`).
const MARK_SIZE = 11

const RANK_MARK_SIZES = {
  medal: GLYPH.lg,
  creature: GLYPH.sm,
  number: GLYPH.xs,
} as const satisfies Record<RankMark, string>

export type ScoreEntry = {
  rank: number
  // Whose row it is. A row with an id opens that player's profile when tapped; a local
  // score that has not reached the board has none, and there is no profile behind it
  // yet to open.
  userId?: string | null
  // Every mark this player wears everywhere their name appears — a crown or a bird for
  // the boards, a phoenix for the last challenge taken — in drawing order, and empty for
  // the great majority who wear none. A list because two of them can be true at once;
  // see `playerMarks`.
  marks: readonly PlayerMark[]
  nickname: string
  score: number
  // What the run took, on a board **measured** by the clock. Undefined on every other
  // board, which has no time to show and no column to show it in.
  timeMs?: number | null
  // How many targets the run took, on a session **measured** by hits. Undefined on every
  // other board, for the reason `timeMs` is.
  hits?: number
  isUser?: boolean
  // What the nickname is coloured by — see lib/name-gradient.ts. Null for a player the
  // counters have never seen, whose name is drawn uncoloured.
  avgAccuracy: number | null
  avgSpeed: number | null
  // Set on a local record that has not reached the board yet — the row says why.
  note?: string
  // When the record was set, ISO. Undefined for a row with no board timestamp.
  achievedAt?: string
}

export function ScoreRow({
  entry,
  accentColor,
  digitFont,
  measure = 'score',
  halo = false,
}: {
  entry: ScoreEntry
  accentColor: string
  // What the board this row is on is ordered by — see `ScoreColumns`, which draws the
  // header these cells sit under and owns the two widths they share.
  measure?: Measure
  // The seven-segment face, or `mono` until it loads. Passed in rather than loaded
  // here: a board is six of these rows, and they should not each ask for the font.
  digitFont: string
  // Set on the gold game-over screen: these rows sit straight on the celebration.
  halo?: boolean
}) {
  const { t } = useLingui()
  const openProfile = useOpenProfile()
  // Every server row carries an id; only the local unpublished row does not.
  const profileId = isNonEmptyString(entry.userId) ? entry.userId : null
  const ranked = RANKED_COLUMN[measure]
  const highlight = entry.isUser === true
  const glow = halo ? ON_GOLD_LABEL_SHADOW : null
  const accentStyle = highlight ? { color: accentColor } : undefined
  // Null past fifth — the player's own row can sit below the board's cut, and there
  // the number is the point.
  const emoji = rankEmoji(entry.rank)
  // Read once per render rather than ticking: the board is a glance, and a row that
  // re-rendered every minute to turn 4M into 5M would buy nothing for the cost.
  const aged = entry.achievedAt === undefined ? null : ageOf(entry.achievedAt, Date.now())
  const age = aged === null ? null : t(aged)
  const note = entry.note ?? age
  return (
    <TrackedPressable
      id="high_scores.score_row"
      // A name is the way into its player's profile, everywhere a name is drawn. The
      // whole row is the target rather than the text: a 10px nickname is not a tap
      // target, and the rank and score beside it belong to the same player.
      onPress={
        profileId === null
          ? undefined
          : () => {
              openProfile(profileId)
            }
      }
      disabled={profileId === null}
      // 18px: the 14px line below plus the two pixels a 13px medal glyph wants either
      // side of it, stated rather than left to font metrics so SkeletonRow can stand
      // exactly as tall and the board holds still while it loads. The row carries no
      // vertical padding of its own any more — five of these are the tallest thing on
      // the intro screen, and the padding was the cheapest 30px on it.
      className="h-[18px] flex-row items-center rounded-lg px-2"
      // The player's own row: a stronger tint than the faint wash it was, and a bar of the
      // board's accent down its leading edge, so the row reads at a glance rather than
      // having to be looked for. The bar is inset by the same pixels the row's padding
      // loses, so nothing on the row shifts between mine and theirs.
      style={
        highlight
          ? {
              backgroundColor: accentColor + '33',
              borderLeftWidth: 3,
              borderLeftColor: accentColor,
              paddingLeft: 5,
            }
          : undefined
      }
    >
      <Text
        selectable={false}
        className={cn(
          // The same class string the `#` over it wears — see `RANK_COLUMN`, which is
          // shared precisely so these two cannot drift apart again.
          RANK_COLUMN,
          'font-mono font-bold leading-[14px] text-dim',
          RANK_MARK_SIZES[rankMark(entry.rank)],
        )}
        style={[accentStyle, glow]}
      >
        {emoji ?? entry.rank}
      </Text>
      <View className="flex-1 flex-row items-baseline gap-1.5">
        {/* Champions carry their mark wherever their name is drawn, so the board says
            who holds the hardest boards without a legend explaining it. Rendered only
            when there is one — an empty Text would still take the row's gap. */}
        {isNonEmptyArray(entry.marks) && <MarkRow marks={entry.marks} size={MARK_SIZE} />}
        {/* The one text on this row that is not the board's colour but the player's.
            Deliberately not accented on the player's own row any more: the name now
            carries what the player has done, and repainting it in the board's accent
            would overwrite exactly that. The tinted background and the accented rank
            already say which row is theirs. */}
        <GradientName
          nickname={entry.nickname}
          avgAccuracy={entry.avgAccuracy}
          avgSpeed={entry.avgSpeed}
          className={TYPE.value}
          style={glow}
        />
        {/* One slot, two things that are never both true: a published row says how
            long its record has stood, an unpublished one says why it is not on the
            board. The note wins outright — "5 min ago" beside NOT PUBLISHED would be
            timing a record the board has never seen. The two registers differ on
            purpose: lower case for the aside, capitals for the warning. */}
        {note !== null && (
          <Text
            selectable={false}
            numberOfLines={1}
            className="font-mono text-[7px] font-bold tracking-[0.5px] text-dim"
            style={glow}
          >
            {note}
          </Text>
        )}
      </View>
      {/* The seven-segment face and the score green every other score in the app
          wears — the top bar's bests, the score above the dial, the game-over
          readout. A board of scores set in the label ink was the one place a number
          did not look like one.

          Except beside a time. On a race the clock is what the places are settled on,
          so the green moves to it, and the score steps back — smaller and dim — to
          what it is there: what the run was worth, and not what it was ranked by.

          Deliberately not accented on the player's own row: the tinted background and
          the rank already say which row is theirs, and a score column that changes
          colour on one line stops reading as a column. */}
      <Text
        selectable={false}
        className={cn(
          ranked === null
            ? [READOUT.row, 'text-score']
            : [READOUT.rowAside, SCORE_COLUMN, 'text-dim'],
        )}
        style={[{ fontFamily: digitFont }, glow]}
      >
        {entry.score}
      </Text>
      {ranked !== null && (
        <Text
          selectable={false}
          className={cn(READOUT.row, ranked.width, 'text-score')}
          style={[{ fontFamily: digitFont }, glow]}
        >
          {sessionFigure(measure, {
            score: entry.score,
            timeMs: entry.timeMs ?? null,
            hits: entry.hits ?? 0,
          })}
        </Text>
      )}
    </TrackedPressable>
  )
}
