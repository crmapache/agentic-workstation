import { useTranslation } from 'react-i18next'

import styles from '../LibraryTab.module.scss'
import type { WritingClockProps } from '../LibraryTab.types'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { waitClock } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * «ИИ пишет сценарий» мерцающей подписью и часы ожидания: черновик идёт минутами, и строка без
 * часов была бы неотличима от «ничего не происходит». Секундный такт - только здесь.
 */
export const WritingClock = ({ since }: WritingClockProps) => {
  const { t } = useTranslation()
  const now = useNow(true, CLOCK_TICK_MS)

  return (
    <>
      <span className={styles.writing}>{t('scenarios.writing.text')}</span>{' '}
      <span className={styles.elapsed}>{waitClock(now - since)}</span>
    </>
  )
}
