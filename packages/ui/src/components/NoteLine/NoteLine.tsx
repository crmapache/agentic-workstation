import clsx from 'clsx'

import styles from './NoteLine.module.scss'
import type { NoteLineProps } from './NoteLine.types'

/**
 * Служебная строка журнала: подпись цветом тона - первое слово абзаца, текст обтекает её и
 * переносится к левому краю, колонки под подписью нет. Справа - время и кнопка. Не метка
 * (Badge): подпись - слово фразы, а не плашка рядом с ней.
 */
export const NoteLine = ({
  label,
  tone = 'neutral',
  pending,
  meta,
  action,
  children,
}: NoteLineProps) => (
  <div role="status" className={clsx(styles.noteLine, styles[tone])}>
    <span className={styles.text}>
      <span className={clsx(styles.label, pending && styles.pending)}>{label}</span> {children}
    </span>
    {(meta || action) && <span className={styles.spacer} />}
    {meta && <span className={styles.meta}>{meta}</span>}
    {action}
  </div>
)
