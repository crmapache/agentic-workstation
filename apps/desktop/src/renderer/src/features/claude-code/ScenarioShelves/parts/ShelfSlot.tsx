import clsx from 'clsx'

import styles from '../ScenarioShelves.module.scss'
import type { ShelfSlotProps } from '../ScenarioShelves.types'

/**
 * Пустое место ростом с несомую строку: куда она ляжет (рамкой рельсы полки) или пустая полка
 * посреди жеста. Рост ровно её: место, уехавшее на другую полку, оставляет и занимает одно и то
 * же, и граница полок под рукой не двигается.
 */
export const ShelfSlot = ({ height, rail }: ShelfSlotProps) => (
  <div
    className={clsx(styles.slot, rail)}
    // eslint-disable-next-line no-restricted-syntax -- рост несомой строки известен только в жесте
    style={{ height }}
    aria-hidden
  />
)
