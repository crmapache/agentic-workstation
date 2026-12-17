import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ICON_SCALE } from '@agentic-workstation/ui/Icon.constants'

import styles from '../QueueCard.module.scss'
import type { QueueFoldProps } from '../QueueCard.types'

/**
 * Стрелка сворачивания очереди: вправо - свёрнута до шапки, вниз - раскрыта, как у потока
 * трекера и строк дерева. Кнопка для клавиатуры и скринридера; мышью сворачивает и сама шапка.
 */
export const QueueFold = ({ queue, isFolded, onToggle }: QueueFoldProps) => {
  const { t } = useTranslation()

  return (
    <button
      type="button"
      className={styles.fold}
      aria-expanded={!isFolded}
      aria-label={t(isFolded ? 'scenarios.queues.fold.expand' : 'scenarios.queues.fold.collapse', {
        name: queue.name,
      })}
      onClick={onToggle}>
      <ChevronRight
        className={clsx(styles.chevron, !isFolded && styles.open)}
        size={ICON_SCALE.sm}
        aria-hidden
      />
    </button>
  )
}
