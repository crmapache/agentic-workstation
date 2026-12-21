import type { MouseEvent } from 'react'
import { useRef, useEffect } from 'react'
import clsx from 'clsx'

import { letterCase } from '../Badge/Badge.utils'
import {
  OPTION_ICON_SIZE,
  DESCRIPTION_ALIGN_IGNORE,
  OPTION_ICON_STROKE_WIDTH,
} from './ListBoxOption.constants'
import styles from './ListBoxOption.module.scss'
import type { ListBoxOptionProps } from './ListBoxOption.types'
import { MatchedText } from './parts/MatchedText'

/**
 * Вариант в ListBox: иконка или значок, подпись с подсвеченными совпадениями, серое
 * пояснение в той же строке и подсказка справа. Одна строка, чтобы в списке поиска
 * помещалось много вариантов; под палец (size touch) - пояснение второй строкой, находка (size
 * tall) - подписью до двух строк, пояснением и куском текста под ней. Пункт меню с фокусом -
 * MenuItem.
 */
export const ListBoxOption = ({
  id,
  label,
  highlight = [],
  code = false,
  description,
  icon: Icon,
  leading,
  hint,
  size = 'md',
  snippet,
  dimmed = false,
  active,
  onSelect,
  onActivate,
}: ListBoxOptionProps) => {
  const ref = useRef<HTMLDivElement>(null)

  // Выделение ушло стрелками за край прокрутки - подтянуть вариант в видимую часть.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  // Нажатие не забирает фокус у поля поиска: печатать можно сразу после клика.
  const handleMouseDown = (event: MouseEvent) => event.preventDefault()

  const visual =
    leading ?? (Icon && <Icon size={OPTION_ICON_SIZE} strokeWidth={OPTION_ICON_STROKE_WIDTH} />)

  return (
    <div
      ref={ref}
      id={id}
      role="option"
      aria-selected={active}
      className={clsx(styles.listBoxOption, size !== 'md' && styles[size], active && styles.active)}
      onMouseDown={handleMouseDown}
      onMouseMove={active ? undefined : onActivate}
      onClick={onSelect}>
      {visual && (
        <span className={styles.visual} aria-hidden>
          {visual}
        </span>
      )}
      <span className={styles.text}>
        <span
          className={clsx(styles.label, code && styles.code, dimmed && styles.dimmed)}
          data-case={size === 'tall' ? letterCase(label) : undefined}>
          <MatchedText text={label} highlight={highlight} />
        </span>
        {description && (
          <span className={styles.description} data-align-ignore={DESCRIPTION_ALIGN_IGNORE}>
            {description}
          </span>
        )}
        {snippet && (
          <span className={styles.snippet}>
            <snippet.icon className={styles.snippetIcon} aria-hidden />
            <span className={styles.snippetText}>
              <MatchedText text={snippet.text} highlight={snippet.highlight} />
            </span>
          </span>
        )}
      </span>
      {hint && <span className={styles.hint}>{hint}</span>}
    </div>
  )
}
