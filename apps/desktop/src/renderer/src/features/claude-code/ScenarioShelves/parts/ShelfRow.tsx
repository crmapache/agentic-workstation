import type { MouseEvent } from 'react'
import clsx from 'clsx'

import styles from '../ScenarioShelves.module.scss'
import type { ShelfRowProps } from '../ScenarioShelves.types'
import { schedulesOf } from '../../scenarios-hours.utils'
import { queuedFor } from '../../scenarios-queue.utils'
import { runsOf } from '../../scenarios-runs.utils'
import { factsOf } from '../../scenarios-shelves-facts.utils'
import { idOfRow } from '../../scenarios-shelves.utils'
import { ShelfFacts } from './ShelfFacts'
import { ShelfGrip } from './ShelfGrip'
import { ShelfHours } from './ShelfHours'
import { ShelfRowActions } from './ShelfRowActions'
import { ShelfRuns } from './ShelfRuns'

/** Нажатие на них - их собственное, а не «открыть сценарий». */
const OWN_PRESS = 'button, [role="button"], a'

/**
 * Строка сценария (ShelfRow в ACC): слева что это за сценарий, справа его часы и всё, что с ним
 * делают, - глаз идёт по колонке, а не поперёк четырёх видов строк. Вся строка открывает
 * редактор: середина, которая ничего не делает, читается как поломка. Под строкой - что этот
 * сценарий сейчас гоняет: на неё же жмут Run второй раз.
 */
export const ShelfRow = ({ scenario, rowKey, shelf, hidden, kit }: ShelfRowProps) => {
  const facts = factsOf(scenario)
  const hours = schedulesOf(kit.view.schedules, scenario)
  const running = runsOf(kit.live, scenario, kit.view.scenarios)
  const queued = queuedFor(kit.view.queue, scenario).length

  const handleEdit = () => kit.actions.edit(scenario)
  const handlePress = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest(OWN_PRESS)) return

    handleEdit()
  }

  return (
    <div
      data-shelf-row={rowKey}
      data-shelf={shelf}
      className={clsx(
        styles.row,
        shelf === 'project' ? styles.railProject : styles.railUser,
        hidden && styles.carried,
      )}>
      <div className={styles.rowMain} role="presentation" onClick={handlePress}>
        <ShelfGrip rowKey={rowKey} shelf={shelf} id={idOfRow(rowKey)} kit={kit} />
        <button type="button" className={styles.rowText} onClick={handleEdit}>
          <span className={styles.rowName}>{scenario.name}</span>
          <ShelfFacts facts={facts} />
        </button>
        {!facts.broken && <ShelfHours hours={hours} />}
        <ShelfRowActions
          scenario={scenario}
          facts={facts}
          hours={hours}
          queued={queued}
          actions={kit.actions}
        />
      </div>
      {running.length > 0 && (
        <ShelfRuns runs={running} marks={kit.marks} onOpen={kit.actions.openRun} />
      )}
    </div>
  )
}
