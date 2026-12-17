import type { ReactNode } from 'react'
import { View } from 'react-native'

import { AZULEJO } from '@/constants/colors'
import { useScheme } from '@/hooks/use-scheme'
import { useTileInk } from '@/hooks/use-tile-grid'

// The sum on a tile of its own: a square of plain glaze with a painted edge, for a scheme whose
// ground is a pattern. On the wall the digits had nothing to be read against but the tiles behind
// them, and the sum is what the whole run is read from. Only the schemes that draw their keys as
// tiles ask for it; under any other the sum is drawn as it was.
export function SumTile({ children, height }: { children: ReactNode; height: number }) {
  const ink = useTileInk()
  const { keys } = useScheme().inks
  const tiled = keys !== null && 'tile' in keys && keys.tile
  if (!tiled) return <>{children}</>
  return (
    <View
      className="items-center justify-center"
      style={{
        height,
        minWidth: height * 1.9,
        paddingHorizontal: 14,
        backgroundColor: AZULEJO.glaze,
        borderWidth: 2,
        borderColor: ink,
      }}
    >
      {children}
    </View>
  )
}
