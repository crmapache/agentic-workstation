import styles from '../VaultView.module.scss'
import type { EntryTilesProps } from '../VaultView.types'
import { useVaultActions } from '../../vault.queries'
import { useVaultStore } from '../../vault.store'
import { useGridDrag } from '../../../../lib/grid-drag.hooks'
import { EntryTile } from './EntryTile'

/**
 * Записи одной группы плитками сеткой - папки или раздела без папки. Плитки переставляют рукой
 * внутри своей сетки (ADR 0292): за неё плитка не выходит, поэтому в другую папку её так не унести.
 */
export const EntryTiles = ({ entries, projectPath, isSearching }: EntryTilesProps) => {
  const panel = useVaultStore((store) => store.panel)
  const openEntry = useVaultStore((store) => store.openEntry)
  const { move, setFavorite } = useVaultActions()
  const drag = useGridDrag(
    entries.map((entry) => entry.id),
    move,
  )
  const openId = panel?.kind === 'entry' && panel.projectPath === projectPath ? panel.id : null

  return (
    <div className={styles.grid} data-tile-grid="" data-landing={drag.isLanding ? '' : undefined}>
      {entries.map((entry) => (
        <EntryTile
          key={entry.id}
          entry={entry}
          selected={entry.id === openId}
          movable={!isSearching && entries.length > 1}
          view={drag.view}
          register={drag.register}
          onPress={drag.onPress}
          onOpen={() => openEntry(projectPath, entry.id)}
          onFavorite={(favorite) => void setFavorite(entry.id, favorite)}
        />
      ))}
    </div>
  )
}
