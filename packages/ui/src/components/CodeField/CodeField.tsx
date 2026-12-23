import type { ChangeEvent, ClipboardEvent } from 'react'
import clsx from 'clsx'

import { CODE_LENGTH, CODE_SPLIT_FROM } from './CodeField.constants'
import styles from './CodeField.module.scss'
import type { CodeFieldProps } from './CodeField.types'
import { codeDigits } from './CodeField.utils'

/**
 * Поле разового кода: клетка на цифру, код из письма вставляется целиком. Настоящее поле одно и
 * лежит поверх клеток - система подставляет в него код сама, скринридер читает его как обычное.
 * Обычный короткий текст - TextField.
 */
export const CodeField = ({
  label,
  value,
  onChange,
  length = CODE_LENGTH,
  disabled = false,
  invalid = false,
  autoFocus = false,
  ref,
}: CodeFieldProps) => {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) =>
    onChange(codeDigits(event.target.value, length))
  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault()
    onChange(codeDigits(event.clipboardData.getData('text'), length))
  }

  return (
    <div className={clsx(styles.codeField, invalid && styles.invalid, disabled && styles.disabled)}>
      <input
        ref={ref}
        className={styles.input}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        disabled={disabled}
        value={value}
        onChange={handleChange}
        onPaste={handlePaste}
      />
      {Array.from({ length }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={clsx(
            styles.cell,
            index === Math.min(value.length, length - 1) && styles.current,
            length >= CODE_SPLIT_FROM && index === Math.ceil(length / 2) && styles.split,
          )}>
          {value[index]}
        </span>
      ))}
    </div>
  )
}
