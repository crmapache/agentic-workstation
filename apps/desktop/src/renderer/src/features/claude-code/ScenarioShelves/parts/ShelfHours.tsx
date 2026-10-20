import clsx from 'clsx'
import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ROW_ICON_SIZE } from '../ScenarioShelves.constants'
import styles from '../ScenarioShelves.module.scss'
import type { ShelfHoursProps } from '../ScenarioShelves.types'
import { whenLabel } from '../../scenarios-hours.utils'
import { hoursNote, comingHours } from '../../scenarios-shelves-facts.utils'

/**
 * Часы сценария своей колонкой справа: сколько их (или какой пропущен) и два ближайших срока.
 * Счёт, срок и пропуск одной строкой в узкой панели переносились на три, а полка, где одна
 * строка в три этажа, читается сломанной.
 */
export const ShelfHours = ({ hours }: ShelfHoursProps) => {
  const { t } = useTranslation()
  const note = hoursNote(hours)

  if (!note) return null

  const coming = comingHours(hours)
  const soon = coming.map((at, index) =>
    t(index === 0 ? 'claudeCode.scenarios.shelves.next' : 'claudeCode.scenarios.shelves.then', {
      when: whenLabel(at),
    }),
  )

  return (
    <span className={styles.hours}>
      <span className={clsx(styles.hoursTop, note.missed !== null && styles.hoursMissed)}>
        <Clock size={ROW_ICON_SIZE} aria-hidden />
        {note.missed !== null
          ? t('claudeCode.scenarios.shelves.missed', { when: whenLabel(note.missed) })
          : t('claudeCode.scenarios.shelves.scheduled', { count: note.count })}
      </span>
      {soon.length > 0 && <span className={styles.hoursNext}>{soon.join(' · ')}</span>}
    </span>
  )
}
