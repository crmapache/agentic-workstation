import clsx from 'clsx'

import { letterCase } from '../Badge/Badge.utils'
import { CallLight } from '../CallLight/CallLight'
import { Spinner } from '../Spinner/Spinner'
import { Tooltip } from '../Tooltip/Tooltip'
import { ICON_SIZE, MARK_CLASS, BUSY_SPINNER_SIZE, ICON_STROKE_WIDTH } from './IconButton.constants'
import styles from './IconButton.module.scss'
import type { IconButtonProps } from './IconButton.types'
import { countText } from './IconButton.utils'

/**
 * Кнопка только с иконкой: переключатели видов в боковых полосах, закрытие вкладки,
 * «открыть проект», отправка сообщения (primary). Подпись обязательна - это и
 * подсказка, и имя для скринридера. Недоступная, которая объясняет почему, -
 * aria-disabled вместо disabled: подсказка всплывает, нажатие ничего не делает.
 * call - свет позвавшего (CallLight): в полосе иконок так горит вид, где кто-то позвал человека.
 * busy - идёт работа по нажатию: на месте иконки Spinner. round - круглая (крестик Toast в кольце
 * отсчёта). tooltip false - без подсказки, когда подпись видна рядом. count - число того, что ждёт
 * человека, мягкой каплей в углу кнопки md (ADR 0217); mark - точка без числа там же (ADR 0251).
 * Кнопка с текстом - Button.
 */
export const IconButton = ({
  icon: Icon,
  label,
  size = 'md',
  variant = 'ghost',
  active,
  tooltipPlacement,
  call,
  callSince,
  busy = false,
  round = false,
  tooltip = true,
  count,
  mark,
  type = 'button',
  onClick,
  ...rest
}: IconButtonProps) => {
  const isUnavailable = rest['aria-disabled'] === true || rest['aria-disabled'] === 'true'
  const shownCount = countText(count)

  const button = (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active}
      aria-busy={busy || undefined}
      className={clsx(
        styles.iconButton,
        styles[size],
        styles[variant],
        active && styles.active,
        call && styles.calling,
        round && styles.round,
        shownCount && styles.counted,
        shownCount && shownCount.length > 1 && styles.countedWide,
      )}
      data-call={call ?? undefined}
      onClick={isUnavailable ? undefined : onClick}
      {...rest}>
      {call !== undefined && <CallLight call={call} since={callSince} />}
      {busy ? (
        <Spinner size={BUSY_SPINNER_SIZE[size]} tone="neutral" />
      ) : (
        <Icon
          className={styles.glyph}
          size={ICON_SIZE[size]}
          strokeWidth={ICON_STROKE_WIDTH}
          aria-hidden
        />
      )}
      {shownCount && (
        <span className={styles.count} data-case={letterCase(shownCount)} aria-hidden>
          {shownCount}
        </span>
      )}
      {mark && !shownCount && (
        <span className={clsx(styles.mark, styles[MARK_CLASS[mark]])} aria-hidden />
      )}
    </button>
  )

  return tooltip ? (
    <Tooltip label={label} placement={tooltipPlacement}>
      {button}
    </Tooltip>
  ) : (
    button
  )
}
