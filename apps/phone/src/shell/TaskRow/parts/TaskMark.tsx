import clsx from 'clsx'
import { Lock, CirclePlay } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerCardSummaryWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import styles from '../TaskRow.module.scss'

/**
 * Состояние задачи знаком, как на карточке окна: ждёт другую - замок, в работе - знак «идёт»,
 * иначе квадрат пункта-дела, у сделанной - отмеченный. Нажать нельзя: с телефона только чтение.
 */
export const TaskMark = ({ task }: { task: TrackerCardSummaryWire }) => {
  const { t } = useTranslation()

  if (task.blocked)
    return <Lock className={styles.mark} role="img" aria-label={t('tracker.waits')} />

  if (task.doing && !task.done) {
    return (
      <CirclePlay
        className={clsx(styles.mark, styles.doing)}
        role="img"
        aria-label={t('tracker.doing')}
      />
    )
  }

  return (
    <span
      className={styles.check}
      role="img"
      aria-label={t(task.done ? 'tracker.done' : 'tracker.open')}>
      <ChoiceMark shape="square" checked={task.done} tone="success" />
    </span>
  )
}
