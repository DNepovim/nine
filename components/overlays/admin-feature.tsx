import { Trans } from '@lingui/react/macro'
import { useEffect, useRef, useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'

import { AdminScreen } from '@/components/overlays/admin-screen'
import { AdminChip, AdminTable } from '@/components/overlays/admin-table'
import {
  AdminVisibilityPicker,
  VisibilityChip,
} from '@/components/overlays/admin-visibility-picker'
import { PrimaryButton } from '@/components/primary-button'
import { DIM_INK } from '@/constants/colors'
import { TYPE } from '@/constants/typography'
import {
  listFeatures,
  loadFeatureReach,
  setFeature,
  type AdminFeature as Feature,
  type FeatureReach,
} from '@/lib/admin/features'
import { cn } from '@/lib/cn'
import { featureLabel } from '@/lib/features'

// The one key whose switch nobody may move, in either direction: hiding it locks every
// admin out of the only screen that could put it back, and making it public puts the
// ADMIN link in front of every player. The database refuses both too — a check
// constraint on `features`, because it has to hold against a migration as well as
// against this screen — and this is only so the switch does not look pressable.
export const PROTECTED_FEATURE = 'admin'

// The note field's floor — the 44 a thumb aims at — and the `py-2` around its text, which
// the content size it reports does not include.
const NOTE_MIN_H = 44
const NOTE_PAD_Y = 16

// One feature's row as the server holds it now, and who it reaches.
async function readFeature(key: string) {
  const [all, mine] = await Promise.all([listFeatures(), loadFeatureReach(key)])
  return {
    row: all.rows.find((r) => r.key === key) ?? null,
    reach: mine.reach,
    error: all.error ?? mine.error,
  }
}

// One feature: its visibility, its note, and — while it is private — who it reaches.
//
// The visibility was a button on the list row that raised a dialog. It lives here now,
// over the names it decides about: the reader about to move the switch can see the roles
// and the people it will move, which a pair of counts on the row never said.
export function AdminFeature({
  feature,
  onChanged,
  onBack,
}: {
  feature: Feature
  onChanged: () => void
  onBack: () => void
}) {
  // Held here rather than read off `feature`, which is the row the list handed over and
  // never hears about a write.
  const [row, setRow] = useState<Feature>(feature)
  const [note, setNote] = useState(feature.note ?? '')
  const [noteHeight, setNoteHeight] = useState(0)
  const [reach, setReach] = useState<FeatureReach>({ roles: [], people: [] })
  const [loading, setLoading] = useState(true)
  // Only CONFIRM waits on a visibility write, and only so it cannot be pressed twice. No
  // flag for the screen: one `busy` dimmed and shut the three options from the moment the
  // screen opened and across every write, so the first tap on one landed on nothing — the
  // bug 46ebbf2 fixed on the list and this screen brought back.
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Writes go out one after another. A tap on CONFIRM blurs the note first, and that
  // blur's write carries the old visibility: sent side by side, whichever landed last
  // would win. Queued, the later one always does.
  const queue = useRef<Promise<void>>(Promise.resolve())
  // How many writes are queued or in flight. Only the last reads back — an earlier one's
  // read would put the old visibility on screen under a confirm still waiting its turn.
  const waiting = useRef(0)
  // The note the latest write carried, so a blur after a write that already sent the
  // draft does not send it again.
  const sentNote = useRef(feature.note ?? '')
  // Whether any write has been sent since the screen opened. The opening read is from
  // before it, so once this is set that read has nothing to say.
  const wrote = useRef(false)

  const locked = row.key === PROTECTED_FEATURE

  // Visibility and note go to the server as one write, so each sends the other's current
  // value — the draft note, not the one the row was opened with.
  const write = (visibility: Feature['visibility'], nextNote: string) => {
    waiting.current += 1
    wrote.current = true
    sentNote.current = nextNote
    // A write is the admin acting again, so it is the one thing that clears a refusal
    // still on screen. A later write landing cleanly must not hide an earlier one that
    // was turned away.
    if (waiting.current === 1) setError(null)
    const run = async () => {
      try {
        const res = await setFeature(
          feature.key,
          visibility,
          nextNote === '' ? null : nextNote,
        )
        if (res.error === null) onChanged()
        else setError(res.error)
        if (waiting.current > 1) return
        // The row and who it reaches, read together: a visibility write changes both.
        const back = await readFeature(feature.key)
        if (waiting.current > 1) return
        if (back.row !== null) setRow(back.row)
        setReach(back.reach)
        if (back.error !== null) setError((current) => current ?? back.error)
      } catch (thrown) {
        // Caught here so the queue stays usable: a rejected link would skip every write
        // after it.
        setError(thrown instanceof Error ? thrown.message : String(thrown))
      } finally {
        waiting.current -= 1
      }
    }
    queue.current = queue.current.then(run)
    return queue.current
  }

  useEffect(() => {
    void (async () => {
      const res = await readFeature(feature.key)
      setLoading(false)
      // A write started before this landed reads back for itself, and this read is from
      // before it: applied, it would put the old visibility back on screen and the next
      // note blur would send that back to the server.
      if (wrote.current) return
      if (res.row !== null) setRow(res.row)
      setReach(res.reach)
      setError(res.error)
    })()
    // Read once on open, keyed on the feature. Every write below reloads deliberately.
  }, [feature.key])

  const confirm = async (visibility: Feature['visibility']) => {
    setConfirming(true)
    // The switch moves on the confirm. A write and a read stand between the press and
    // the truth, and a control that shows nothing until both land is one you press again.
    setRow((current) => ({ ...current, visibility }))
    try {
      await write(visibility, note)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <AdminScreen
      error={error}
      heading={
        <View className="mb-2.5 flex-row items-center justify-between gap-3">
          <Text
            selectable={false}
            numberOfLines={1}
            className={cn(TYPE.cardTitle, 'shrink text-primary')}
          >
            {featureLabel(row.key)}
            {locked ? ' 🔒' : ''}
          </Text>
          <VisibilityChip visibility={row.visibility} />
        </View>
      }
      footer={
        <PrimaryButton id="admin.done" onPress={onBack} label={<Trans>DONE</Trans>} />
      }
    >
      {/* The note is a text field, and a tap that only puts the keyboard away is the
          tap somebody counts as the first of two. */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!row.inBuild && (
          <Text selectable={false} className={cn(TYPE.hint, 'mb-2 text-red-500')}>
            {/* A row the database holds and this build does not: a key left behind by
                a migration, or a device older than the server. */}
            ⚠ <Trans>not in this build</Trans>
          </Text>
        )}

        <Text selectable={false} className={cn(TYPE.caption, 'mb-1.5 text-dim')}>
          <Trans>VISIBILITY</Trans>
        </Text>
        <AdminVisibilityPicker
          // Keyed on what the server holds, so a refused confirm read back as the old
          // position starts the choice over from there.
          key={row.visibility}
          visibility={row.visibility}
          // Not shut while the screen reads: the row the list handed over already says
          // where the switch stands. Only the tables of who it reaches wait for the read.
          disabled={locked}
          confirming={confirming}
          onConfirm={(next) => {
            void confirm(next)
          }}
        />
        {locked && (
          <Text selectable={false} className={cn(TYPE.hint, 'mt-1.5 text-dim')}>
            <Trans>
              This screen. It stays private: it cannot be hidden or made public.
            </Trans>
          </Text>
        )}

        <Text selectable={false} className={cn(TYPE.caption, 'mb-1.5 mt-4 text-dim')}>
          <Trans>NOTE</Trans>
        </Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          onBlur={() => {
            if (note !== sentNote.current) void write(row.visibility, note)
          }}
          placeholder="why"
          placeholderTextColor={DIM_INK}
          multiline
          // As tall as what is written in it, so the whole note is read without
          // scrolling inside the field. A multiline field is a fixed height on web and
          // scrolls its own text; its content size is the height to take instead.
          scrollEnabled={false}
          onContentSizeChange={(event) => {
            setNoteHeight(event.nativeEvent.contentSize.height)
          }}
          style={{ height: Math.max(NOTE_MIN_H, noteHeight + NOTE_PAD_Y) }}
          className={cn(
            TYPE.value,
            'rounded-xl border border-muted bg-surface px-2.5 py-2 text-primary',
          )}
        />

        <Reach visibility={row.visibility} reach={reach} loading={loading} />
      </ScrollView>
    </AdminScreen>
  )
}

// Who the feature reaches. Listed only while it is private: hidden is nobody and public
// is everybody, and either way a list of names would be answering a question the switch
// above has already answered.
function Reach({
  visibility,
  reach,
  loading,
}: {
  visibility: Feature['visibility']
  reach: FeatureReach
  loading: boolean
}) {
  if (visibility !== 'private') {
    return (
      <Text selectable={false} className={cn(TYPE.prose, 'mt-4 text-dim')}>
        {visibility === 'hidden' ? (
          <Trans>Nobody sees this feature, whatever a role or an override says.</Trans>
        ) : (
          <Trans>Everybody sees this feature, whatever a role or an override says.</Trans>
        )}
      </Text>
    )
  }

  return (
    <View>
      <Text selectable={false} className={cn(TYPE.caption, 'mb-1.5 mt-4 text-dim')}>
        <Trans>ROLES</Trans>
      </Text>
      <AdminTable
        loading={loading}
        columns={[
          { label: 'ROLE', tone: 'name' },
          { label: 'HOLDING', width: 62, align: 'right' },
        ]}
        rows={reach.roles.map((role) => ({
          key: role.key,
          cells: [role.label, String(role.personCount)],
        }))}
        empty={<Trans>No role's stack holds this feature.</Trans>}
      />

      <Text selectable={false} className={cn(TYPE.caption, 'mb-1.5 mt-4 text-dim')}>
        <Trans>PEOPLE</Trans>
      </Text>
      <AdminTable
        loading={loading}
        columns={[
          { label: 'PLAYER', tone: 'name' },
          { label: 'WHERE FROM', width: 110, align: 'right' },
        ]}
        rows={reach.people.map((person) => ({
          key: person.id,
          cells: [
            person.nickname ?? '—',
            // From a role, named — the chip says which stack to open to change it. From
            // an override, said so: that one is changed on the person, not the role.
            person.via === 'role' ? (
              <AdminChip label={person.roleLabel ?? '—'} tone="strong" />
            ) : (
              <AdminChip label="OVERRIDE" tone="filled" />
            ),
          ],
        }))}
        empty={<Trans>Nobody reaches this feature.</Trans>}
      />
    </View>
  )
}
