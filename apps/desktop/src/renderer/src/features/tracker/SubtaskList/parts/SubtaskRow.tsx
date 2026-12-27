import type { MouseEvent } from 'react'
import { clsx } from 'clsx'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import styles from '../SubtaskList.module.scss'
import type { SubtaskRowProps } from '../SubtaskList.types'
import { useSubtaskActions } from '../../subtask.actions'
import { SubtaskFacts } from './SubtaskFacts'

/** Нажатие по подзадаче - не нажатие по плитке: она не открывается и не едет за рукой. */
const keepCard = (event: MouseEvent) => event.stopPropagation()

/**
 * Подзадача строкой с галочкой (ADR 0296): текст, под ним чего ждёт и её день. Отметить можно прямо
 * на плитке, и у закрытой сценарием карточки тоже: прогон и человек отмечают одно и то же.
 */
export const SubtaskRow = ({
  card,
  subtask,
  today,
  day,
  isWaitShown,
  isShort,
}: SubtaskRowProps) => {
  const { update } = useSubtaskActions(card)

  const handleToggle = (event: MouseEvent) => {
    event.stopPropagation()
    void update(subtask.id, { done: !subtask.done })
  }

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={subtask.done}
      className={styles.row}
      onMouseDown={keepCard}
      onClick={handleToggle}>
      <span className={styles.mark}>
        <ChoiceMark shape="square" checked={subtask.done} tone="success" />
      </span>
      <span className={styles.body}>
        <span
          className={clsx(styles.text, isShort && styles.short, subtask.done && styles.done)}
          data-case={letterCase(subtask.text)}>
          {subtask.text}
        </span>
        <SubtaskFacts subtask={subtask} today={today} day={day} isWaitShown={isWaitShown} />
      </span>
    </button>
  )
}
