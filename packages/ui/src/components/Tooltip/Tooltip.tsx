import clsx from 'clsx'

import { NextFloatingDelayGroup } from '@floating-ui/react'

import { letterCase } from '../Badge/Badge.utils'
import { TOOLTIP_DELAY, TOOLTIP_GROUP_TIMEOUT_MS } from './Tooltip.constants'
import { useTooltip } from './Tooltip.hooks'
import styles from './Tooltip.module.scss'
import type { TooltipProps, TooltipGroupProps } from './Tooltip.types'
import { TipBubble } from './parts/TipBubble'
import { TooltipDetailsBody } from './parts/TooltipDetailsBody'

/**
 * Подсказка у элемента вместо системного title: плашка со стрелкой к нему, появляется с
 * задержкой при наведении или фокусе с клавиатуры. Место, переворот у края окна и стрелку
 * считает Floating UI, плашка лежит в верхнем слое (popover="hint"). С details - справка в
 * несколько строк (показание и его числа), без - строка текста. inline - у слов посреди абзаца. Для скринридера не
 * дублируется: у элемента внутри должно быть своё имя (aria-label или текст).
 */
export const Tooltip = ({
  label,
  placement = 'bottom',
  details,
  stretch = false,
  inline = false,
  disabled = false,
  children,
}: TooltipProps) => {
  const { tip, isOpen, isInstant, setReference, referenceProps, floatingProps } = useTooltip(
    placement,
    { disabled, inline },
  )

  return (
    <span
      ref={setReference}
      className={clsx(styles.anchor, stretch && styles.stretch, inline && styles.inline)}
      {...referenceProps}>
      {children}
      {isOpen && (
        <TipBubble
          {...floatingProps}
          tip={tip}
          instant={isInstant}
          className={clsx(styles.tooltip, details && styles.details)}>
          {details ? (
            <TooltipDetailsBody title={label} details={details} />
          ) : (
            <span className={styles.text} data-case={letterCase(label)}>
              {label}
            </span>
          )}
        </TipBubble>
      )}
    </span>
  )
}

/**
 * Общая задержка подсказок области: первая ждёт, а соседняя, наведённая вскоре после неё,
 * открывается сразу - по полосе иконок ведут рукой и читают подписи подряд. Ставится один раз
 * у корня окна; без неё каждая подсказка ждёт сама.
 */
export const TooltipGroup = ({ children }: TooltipGroupProps) => (
  <NextFloatingDelayGroup delay={TOOLTIP_DELAY} timeoutMs={TOOLTIP_GROUP_TIMEOUT_MS}>
    {children}
  </NextFloatingDelayGroup>
)
