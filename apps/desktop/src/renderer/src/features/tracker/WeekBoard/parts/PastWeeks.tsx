import styles from '../WeekBoard.module.scss'
import type { PastWeeksProps } from '../WeekBoard.types'
import { PastLine } from './PastLine'
import { WeekSheet } from './WeekSheet'

/** Прошлые недели, последняя сверху: строками, а нажатая строка - целой неделей на своём месте. */
export const PastWeeks = ({ weeks, opened, onToggle, daysOf, today, width }: PastWeeksProps) => (
  <div className={styles.past}>
    {weeks.map((week) =>
      opened.has(week.monday) ? (
        <WeekSheet
          key={week.monday}
          monday={week.monday}
          days={daysOf(week.monday)}
          today={today}
          width={width}
          onCollapse={() => onToggle(week.monday)}
        />
      ) : (
        <PastLine key={week.monday} week={week} onOpen={() => onToggle(week.monday)} />
      ),
    )}
  </div>
)
