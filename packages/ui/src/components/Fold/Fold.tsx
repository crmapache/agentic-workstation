import { useId } from 'react'
import clsx from 'clsx'
import { ChevronUp, ChevronDown } from 'lucide-react'

import { Button } from '../Button/Button'
import { FOLD_LINES } from './Fold.constants'
import { useFold } from './Fold.hooks'
import styles from './Fold.module.scss'
import type { FoldProps } from './Fold.types'
import { FOLD_MEASURES } from './Fold.utils'

const FOLDED = { 3: styles.folded3, 6: styles.folded6, 12: styles.folded12 } as const

/**
 * Длинный текст, свёрнутый до первых строк (шесть, touch - три, или сколько сказано в lines), с
 * кнопкой под ним: раскрывает его здесь же и сворачивает обратно. Текст короче - кнопки нет. Для текста, под которым стоит то, что должно быть
 * видно сразу (описание карточки над её комментариями). Строка, прячущая своё содержимое целиком, -
 * Disclosure, раздел с шапкой - Section collapse.
 */
export const Fold = ({
  showLabel,
  hideLabel,
  size = 'sm',
  lines = FOLD_LINES[size],
  children,
}: FoldProps) => {
  const textId = useId()
  const { textRef, isExpanded, canFold, cut, toggle } = useFold(
    children,
    true,
    FOLD_MEASURES[lines],
  )
  const isTouch = size === 'touch'

  return (
    <div className={styles.fold}>
      <div
        ref={textRef}
        id={textId}
        className={clsx(styles.text, !isExpanded && FOLDED[lines])}
        // eslint-disable-next-line no-restricted-syntax -- высоту целых строк даёт замер текста
        style={cut !== null && !isExpanded ? { maxHeight: cut } : undefined}>
        {children}
      </div>
      {canFold && (
        <div className={isTouch ? styles.toggleTouch : styles.toggleSm}>
          <Button
            variant="ghost"
            size={size}
            icon={isExpanded ? ChevronUp : ChevronDown}
            aria-expanded={isExpanded}
            aria-controls={textId}
            onClick={toggle}>
            {isExpanded ? hideLabel : showLabel}
          </Button>
        </div>
      )}
    </div>
  )
}
