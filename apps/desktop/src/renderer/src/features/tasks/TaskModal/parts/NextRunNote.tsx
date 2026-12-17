import { useTranslation } from 'react-i18next'

import { nextDue, intervalMinutes } from '@shared/task-clock'

import styles from '../TaskModal.module.scss'
import type { NextRunNoteProps } from '../TaskModal.types'
import { CLOCK_TICK_MS } from '../../tasks.constants'
import { useTaskWords } from '../../tasks.hooks'
import { scheduleOf } from '../../tasks.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * Когда задание пойдёт в следующий раз - тем же счётом, что у главного процесса, и пропущенный
 * срок; у interval - сколько прогонов в выбранный день: так видно, включён ли конец окна.
 */
export const NextRunNote = ({ schedule, skipAt }: NextRunNoteProps) => {
  const { t } = useTranslation()
  const words = useTaskWords()
  const now = useNow(true, CLOCK_TICK_MS)
  const saved = scheduleOf(schedule)
  const due = nextDue(saved, now)
  // Пропуск держится, пока ближайший срок тот же (главный процесс решает так же при сохранении).
  const after = due > 0 && due === skipAt ? nextDue(saved, due) : 0
  const next = after
    ? t('tasks.form.nextSkipping', {
        when: words.moment(after, now),
        skipped: words.moment(due, now),
      })
    : due
      ? t('tasks.form.next', { when: words.moment(due, now) })
      : t('tasks.form.noNext')
  const perDay =
    saved.repeat === 'interval'
      ? t('tasks.form.perDay', { count: intervalMinutes(saved).length })
      : ''

  return <span className={styles.note}>{[next, perDay].filter(Boolean).join(' · ')}</span>
}
