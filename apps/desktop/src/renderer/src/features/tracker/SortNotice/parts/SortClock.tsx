import { useTranslation } from 'react-i18next'

import styles from '../SortNotice.module.scss'
import type { SortClockProps } from '../SortNotice.types'
import { SORT_TICK_MS } from '../../tracker.constants'
import { waitClock } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * «ИИ сортирует» дышащей подписью и часы ожидания: ждать бывает и минуты. Секундный такт - только
 * здесь, а не у всей колонки.
 */
export const SortClock = ({ since, compact }: SortClockProps) => {
  const { t } = useTranslation()
  const now = useNow(true, SORT_TICK_MS)

  return (
    <>
      <span className={styles.sorting}>
        {t(compact ? 'tracker.sorting.textShort' : 'tracker.sorting.text')}
      </span>{' '}
      <span className={styles.elapsed}>{waitClock(now - since)}</span>
    </>
  )
}
