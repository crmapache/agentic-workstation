import { createPortal } from 'react-dom'

import { useDragPoint } from '../ScenarioShelves.hooks'
import styles from '../ScenarioShelves.module.scss'
import type { LiftedRowProps } from '../ScenarioShelves.types'
import { ShelfRow } from './ShelfRow'

/**
 * Копия несомой строки за рукой (LiftedRow и DragOverlay в ACC) - своим слоем поверх всего,
 * порталом в body: строку, переехавшую в другой список, сама строка за рукой не донесёт, а
 * системный снимок не перекрасить. Краска - рельса той полки, куда строка ляжет сейчас.
 */
export const LiftedRow = ({ carried, scenario, kit }: LiftedRowProps) => {
  const point = useDragPoint(carried.at)

  return createPortal(
    <div
      className={styles.lifted}
      // eslint-disable-next-line no-restricted-syntax -- место копии - рука, меняется на каждом движении
      style={{ left: point.x - carried.grabX, top: point.y - carried.grab, width: carried.width }}
      aria-hidden
      inert>
      <ShelfRow
        scenario={scenario}
        rowKey={carried.key}
        shelf={carried.place.shelf}
        hidden={false}
        kit={kit}
      />
    </div>,
    document.body,
  )
}
