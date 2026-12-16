import { useTranslation } from 'react-i18next'

import styles from '../TasksView.module.scss'
import type { WritingClockProps } from '../TasksView.types'
import { CLOCK_SECOND_MS } from '../../tasks.constants'
import { waitClock } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * «ИИ пишет задание» мерцающей подписью и часы ожидания. Ответ приходит через десятки секунд, и
 * строка без часов была бы неотличима от «ничего не происходит». Секундный такт - только здесь,
 * а не у всего списка.
 */
export const WritingClock = ({ since }: WritingClockProps) => {
  const { t } = useTranslation()
  const now = useNow(true, CLOCK_SECOND_MS)

  return (
    <>
      <span className={styles.writing}>{t('tasks.writing.text')}</span>{' '}
      <span className={styles.elapsed}>{waitClock(now - since)}</span>
    </>
  )
}
