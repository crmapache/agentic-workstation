import { useId } from 'react'
import clsx from 'clsx'

import { MenuChevron } from '../MenuChevron/MenuChevron'
import { CHEVRON_SIZE } from './SelectField.constants'
import { useLabelPress } from './SelectField.hooks'
import styles from './SelectField.module.scss'
import type { SelectFieldProps } from './SelectField.types'

/**
 * Поле выбора формы: подпись над рамкой поля ввода, в рамке - значение и стрелка. Открывает
 * список, который рисует тот, кто поле поставил (Menu в Popover шириной с поле). В отличие от
 * тихой DropdownButton (шапка окна, строка под полем ввода) стоит в форме рядом с TextField и
 * TextArea: та же подпись, та же рамка, и видно, что это поле, а не заголовок.
 */
export const SelectField = ({
  label,
  hideLabel = false,
  value,
  placeholder = '',
  leading,
  fit = false,
  type = 'button',
  'aria-expanded': expanded,
  ...rest
}: SelectFieldProps) => {
  const id = useId()
  const labelPress = useLabelPress()
  const shown = value ?? placeholder

  return (
    <div className={clsx(styles.selectField, fit && styles.fit)}>
      <label
        htmlFor={id}
        className={clsx(styles.label, hideLabel && styles.hidden)}
        {...labelPress}>
        {label}
      </label>
      <button
        id={id}
        type={type}
        aria-haspopup="menu"
        aria-label={`${label}: ${shown}`}
        aria-expanded={expanded}
        className={styles.box}
        {...rest}>
        {leading}
        <span className={clsx(styles.value, value === null && styles.placeholder)}>{shown}</span>
        <MenuChevron expanded={expanded} size={CHEVRON_SIZE} />
      </button>
    </div>
  )
}
