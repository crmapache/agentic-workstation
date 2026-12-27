import { clsx } from 'clsx'
import { Hourglass, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../SubtaskList.module.scss'
import type { SubtaskFactsProps } from '../SubtaskList.types'
import { useDueLabel } from '../../tracker.hooks'
import { dueTone, dueInDay } from '../../tracker.utils'

/**
 * Чего подзадача ждёт и её день (у ждущей - когда проверить) строкой под текстом. В дне недели от
 * дня остаётся то, чего не говорит шапка (dueInDay). У сделанной строки нет: ждать уже нечего.
 */
export const SubtaskFacts = ({ subtask, today, day, isWaitShown }: SubtaskFactsProps) => {
  const { t } = useTranslation()
  const { due, done, waits } = subtask
  const label = useDueLabel(due, today)
  const shown =
    due && due.date === day ? dueInDay({ day: due, done, repeat: null }, today) : due && 'whole'
  const hasWaits = waits !== '' && !isWaitShown

  if (done || (!hasWaits && !shown)) return null

  return (
    <span className={styles.facts}>
      {hasWaits && (
        <span className={clsx(styles.fact, styles.waits)}>
          <Hourglass role="img" aria-label={t('tracker.card.waitsFor')} />
          <span className={styles.wait} data-case={letterCase(waits)}>
            {waits}
          </span>
        </span>
      )}
      {due && shown && (
        <span className={styles.fact} data-tone={dueTone(due, today, false)}>
          <CalendarDays aria-hidden />
          <span className={styles.day}>{shown === 'time' ? due.time : label}</span>
        </span>
      )}
    </span>
  )
}
