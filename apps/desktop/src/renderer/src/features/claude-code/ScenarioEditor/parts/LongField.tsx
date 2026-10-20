import { useId } from 'react'
import clsx from 'clsx'

import styles from '../ScenarioEditor.module.scss'
import type { LongFieldProps } from '../ScenarioEditor.types'

/**
 * Многострочное поле прозы с подписью капсом: брифинг головы, DONE WHEN, HAND ON, что за
 * список. Растёт с текстом до потолка. Промпт карточки - не это поле, а PromptField: там код.
 */
export const LongField = ({
  label,
  aside,
  value,
  placeholder,
  note,
  tall = false,
  onChange,
}: LongFieldProps) => {
  const id = useId()

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
        {aside && <span className={styles.aside}>{aside}</span>}
      </label>
      <textarea
        id={id}
        className={clsx(styles.area, tall && styles.areaTall)}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {note && <p className={styles.note}>{note}</p>}
    </div>
  )
}
