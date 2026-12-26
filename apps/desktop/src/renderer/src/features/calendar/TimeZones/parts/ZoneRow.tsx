import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import styles from '../TimeZones.module.scss'
import type { ZoneRowProps } from '../TimeZones.types'
import { dayMoment } from '../TimeZones.utils'
import { weekdayDayLabel } from '../../../../lib/dates.utils'
import { signedHours } from '../../../../lib/time-zones.utils'
import { ZoneTimeField } from './ZoneTimeField'

/**
 * Пояс в панели: город, под ним сокращение (CST), разница со своими часами и день, справа поле времени. День, который
 * не совпал со своим, выделен: звонок «завтра» легче всего проглядеть.
 */
export const ZoneRow = ({ row, onPick }: ZoneRowProps) => {
  const { t } = useTranslation()
  const shift =
    row.shift === 0
      ? t('calendar.timeZones.sameTime')
      : t('calendar.timeZones.shift', { hours: signedHours(row.shift) })

  return (
    <li className={styles.row}>
      <div className={styles.place}>
        <span className={styles.city}>{row.city}</span>
        <span className={styles.note}>
          {row.short && `${row.short} · `}
          {row.isLocal ? t('calendar.timeZones.yours') : shift}
          {' · '}
          <span className={clsx(row.isOtherDay && styles.otherDay)}>
            {weekdayDayLabel(dayMoment(row.day))}
          </span>
        </span>
      </div>
      <div className={styles.time}>
        <ZoneTimeField
          label={t('calendar.timeZones.timeIn', { city: row.city })}
          minutes={row.minutes}
          onChange={(minutes) => onPick(row, minutes)}
        />
      </div>
    </li>
  )
}
