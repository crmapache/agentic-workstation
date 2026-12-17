import { clsx } from 'clsx'

import styles from './CardNumber.module.scss'
import type { CardNumberProps } from './CardNumber.types'

/**
 * Номер карточки первым словом заголовка (ADR 0229): «#412», тихо и моноширинно, чтобы карточку
 * узнавали по номеру сразу. Стоит внутри строки заголовка; номера ещё нет - ничего.
 */
export const CardNumber = ({ number, size }: CardNumberProps) =>
  number === null ? null : <span className={clsx(styles.number, styles[size])}>{`#${number}`}</span>
