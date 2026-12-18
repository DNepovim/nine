import { Trans } from '@lingui/react/macro'
import { View } from 'react-native'

import { LinkButton } from '@/components/link-button'
import type { useVoteView, voteFill } from '@/components/overlays/next-vote'
import { PrimaryButton } from '@/components/primary-button'
import { darkGradientOf } from '@/modes'

// The way out of the vote card. Once a pick has been made and the card has settled on it,
// the dialog has said what it had to and the way out is the thing to press: a CTA in the
// picked challenge's own colours, rather than the quiet link that is right while the
// player is still choosing. Before that it stays a link — a loud button under two tiles
// would read as the answer.
//
// `notNow` is the rating dialog's wording for the unsettled step; the dialog of the
// vote's own has only CLOSE.
export function VoteFinish({
  view,
  fill,
  notNow = false,
  onClose,
}: {
  view: ReturnType<typeof useVoteView>
  fill: ReturnType<typeof voteFill>
  notNow?: boolean
  onClose: () => void
}) {
  if (view.settled && view.settledId !== null) {
    return (
      <View className="mt-5 w-full">
        <PrimaryButton
          id="vote.dismiss"
          onPress={onClose}
          gradient={darkGradientOf(view.settledId)}
          label={<Trans>CLOSE</Trans>}
        />
      </View>
    )
  }
  return (
    <LinkButton
      id="vote.dismiss"
      className="mt-5"
      icon="close-outline"
      light={fill !== undefined}
      label={notNow ? <Trans>NOT NOW</Trans> : <Trans>CLOSE</Trans>}
      onPress={onClose}
    />
  )
}
