import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { ChevronRight } from 'lucide-react'

import { letterCase } from '../Badge/Badge.utils'
import { ChoiceMark } from '../ChoiceMark/ChoiceMark'
import {
  MENU_ICON_SIZE,
  MENU_ITEM_ROLE,
  TWO_ROW_ALIGN_IGNORE,
  MENU_ICON_STROKE_WIDTH,
} from './MenuItem.constants'
import styles from './MenuItem.module.scss'
import type { MenuItemProps } from './MenuItem.types'

/**
 * Пункт меню: иконка или значок, подпись, по желанию вторая строка и подсказка
 * справа (объяснение во второй строке - с переносом, wrapDescription: тогда значок, отметка и
 * подсказка стоят у первой строки, а не у середины абзаца). Выбор закрывает
 * всплывающую панель, в которой пункт стоит (с keepOpen - нет: дальше следующий шаг). С selection -
 * вариант выбора с отметкой (вопрос с вариантами ответа). С iconTone и chevron -
 * строка бокового меню: иконка в плитке, значение справа, стрелка на следующий экран. С expanded -
 * пункт, за которым меню сбоку (его ставит MenuSubmenu). С danger - удаление: красный значок без
 * плитки.
 */
export const MenuItem = ({
  label,
  description,
  wrapDescription = false,
  icon: Icon,
  leading,
  current = false,
  disabled = false,
  hint,
  hintTone,
  iconTone,
  danger = false,
  chevron = false,
  selection,
  checked = false,
  keepOpen = false,
  expanded,
  onSelect,
}: MenuItemProps) => {
  const opensMenu = expanded !== undefined

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (selection !== 'multiple' && !keepOpen && !opensMenu)
      event.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
    onSelect()
  }

  const mark = selection && (
    <ChoiceMark shape={selection === 'single' ? 'circle' : 'square'} checked={checked} />
  )
  const visual =
    mark ??
    leading ??
    (Icon ? (
      <Icon size={MENU_ICON_SIZE} strokeWidth={MENU_ICON_STROKE_WIDTH} aria-hidden />
    ) : (
      <span className={styles.placeholder} />
    ))

  return (
    <button
      type="button"
      role={selection ? MENU_ITEM_ROLE[selection] : 'menuitem'}
      disabled={disabled}
      aria-current={current || undefined}
      aria-checked={selection ? checked : undefined}
      aria-haspopup={opensMenu ? 'menu' : undefined}
      aria-expanded={expanded}
      className={clsx(
        styles.menuItem,
        (current || (selection && checked)) && styles.current,
        expanded && styles.expanded,
        wrapDescription && styles.wrapped,
        danger && styles.destructive,
      )}
      onClick={handleClick}>
      <span
        className={clsx(styles.visual, iconTone && [styles.tile, styles[iconTone]])}
        data-align-ignore={description && !wrapDescription ? TWO_ROW_ALIGN_IGNORE : undefined}>
        {visual}
      </span>
      <span className={styles.text}>
        <span className={styles.label} data-case={letterCase(label)}>
          {label}
        </span>
        {description && <span className={styles.description}>{description}</span>}
      </span>
      {hint && (
        <span className={clsx(styles.hint, hintTone && [styles.toned, styles[hintTone]])}>
          {hint}
        </span>
      )}
      {(chevron || opensMenu) && (
        <ChevronRight
          className={styles.chevron}
          size={MENU_ICON_SIZE}
          strokeWidth={MENU_ICON_STROKE_WIDTH}
          aria-hidden
        />
      )}
    </button>
  )
}
