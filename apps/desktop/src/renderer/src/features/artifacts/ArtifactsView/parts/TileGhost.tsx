import { Shapes } from 'lucide-react'

import styles from '../ArtifactsView.module.scss'
import type { TileGhostProps } from '../ArtifactsView.types'

/** Ярлык страницы под рукой, пока её несут в чат. Место меняется каждым движением - прямо в style. */
export const TileGhost = ({ grab }: TileGhostProps) => (
  <div
    className={styles.ghost}
    aria-hidden
    // eslint-disable-next-line no-restricted-syntax -- место идёт за рукой
    style={{ left: grab.x, top: grab.y }}>
    <Shapes className={styles.ghostIcon} />
    <span className={styles.ghostTitle}>{grab.card.title}</span>
  </div>
)
