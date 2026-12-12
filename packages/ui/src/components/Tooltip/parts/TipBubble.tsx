import type { ToggleEvent } from 'react'
import clsx from 'clsx'

import { FloatingArrow } from '@floating-ui/react'

import {
  TIP_ARROW_WIDTH,
  TIP_ARROW_HEIGHT,
  TIP_ARROW_STROKE,
  TIP_ARROW_TIP_RADIUS,
} from '../Tooltip.constants'
import styles from '../Tooltip.module.scss'
import type { TipBubbleProps } from '../Tooltip.types'
import { isOwnToggle } from '../../Popover/Popover.utils'

/**
 * Плашка подсказки со стрелкой к элементу - общая у Tooltip и ChartTip. Верхний слой
 * (popover="hint"), место и стрелку ведёт useTipPosition. Стрелка рисуется цветом плашки
 * (currentColor) с обводкой цветом рамки - на стыке рамка плашки разомкнута, и стрелка
 * выходит из неё одним контуром. Для скринридера молчит: имя - у самого элемента.
 */
export const TipBubble = ({
  tip,
  instant = false,
  className,
  children,
  ...rest
}: TipBubbleProps) => {
  const { context, side, floatingStyles, attachArrow, attachFloating } = tip

  // Браузер прячет подсказку сам: Esc, клик мимо, другая подсказка в верхнем слое. Закрыта
  // она должна быть и для React - иначе при новом наведении не откроется: «уже открыта».
  const handleToggle = (event: ToggleEvent<HTMLSpanElement>) => {
    if (isOwnToggle(event) && event.newState === 'closed') context.onOpenChange(false)
  }

  return (
    <span
      {...rest}
      ref={attachFloating}
      popover="hint"
      aria-hidden
      className={clsx(styles.bubble, className)}
      data-side={side}
      data-instant={instant ? '' : undefined}
      onToggle={handleToggle}
      // eslint-disable-next-line no-restricted-syntax -- место у элемента Floating UI считает на лету
      style={floatingStyles}>
      {children}
      <FloatingArrow
        ref={attachArrow}
        context={context}
        className={styles.arrow}
        width={TIP_ARROW_WIDTH}
        height={TIP_ARROW_HEIGHT}
        tipRadius={TIP_ARROW_TIP_RADIUS}
        strokeWidth={TIP_ARROW_STROKE}
        fill="currentColor"
      />
    </span>
  )
}
