import { msg } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import { Text, View } from 'react-native'

import { TYPE } from '@/constants/typography'
import { cn } from '@/lib/cn'

// What the board cannot say for itself while the connection is down: everyone else's rows
// are hidden rather than stale, and a run played now is not kept. One line for every
// screen that draws the board — intro, pause and game over.
const NOTICE = msg`CONNECT TO SEE OTHERS' BESTS AND SAVE YOURS`

export function OfflineNotice() {
  const { t } = useLingui()
  return (
    <View className="mt-3 items-center">
      <Text selectable={false} className={cn(TYPE.sectionLabel, 'text-dim')}>
        <Trans>YOU'RE OFFLINE</Trans>
      </Text>
      <Text
        selectable={false}
        className={cn(TYPE.caption, 'mt-1 max-w-[240px] text-center text-dim')}
      >
        {t(NOTICE)}
      </Text>
    </View>
  )
}
