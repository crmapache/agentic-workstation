import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import { ROW_CHEVRON_SIZE } from './ListRow.constants'
import styles from './ListRow.module.scss'
import type { ListRowProps } from './ListRow.types'

/**
 * Строка списка под палец: не ниже цели касания, нажимается вся. Без onClick - просто строка
 * сведений (элемент очереди, у которого свои кнопки ниже). Свои кнопки строки (aside) стоят
 * справа рядом с нажимаемой частью, а не внутри неё.
 */
export const ListRow = ({
  title,
  description,
  detail,
  leading,
  trailing,
  aside,
  onClick,
  muted,
  wrap,
  markFirstLine,
}: ListRowProps) => {
  const content = (
    <>
      {leading && <span className={styles.leading}>{leading}</span>}
      <span className={styles.texts}>
        <span className={clsx(styles.title, wrap && styles.wrap)} data-case={letterCase(title)}>
          {title}
        </span>
        {description && <span className={styles.description}>{description}</span>}
        {detail && <span className={styles.detail}>{detail}</span>}
      </span>
      {trailing && <span className={styles.trailing}>{trailing}</span>}
    </>
  )
  const side = aside && <span className={styles.aside}>{aside}</span>

  if (!onClick) {
    return (
      <div
        role="listitem"
        className={clsx(styles.row, muted && styles.muted, markFirstLine && styles.firstLine)}>
        {content}
        {side}
      </div>
    )
  }

  return (
    <div role="listitem" className={styles.item}>
      <button
        type="button"
        className={clsx(
          styles.row,
          styles.pressable,
          muted && styles.muted,
          markFirstLine && styles.firstLine,
        )}
        onClick={onClick}>
        {content}
        <ChevronRight className={styles.chevron} size={ROW_CHEVRON_SIZE} aria-hidden />
      </button>
      {side}
    </div>
  )
}
