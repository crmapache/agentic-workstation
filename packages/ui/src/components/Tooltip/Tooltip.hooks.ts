import { useState, useCallback } from 'react'

import {
  flip,
  arrow,
  shift,
  inline,
  offset,
  useFocus,
  useHover,
  autoUpdate,
  useDismiss,
  useFloating,
  useInteractions,
  useNextDelayGroup,
} from '@floating-ui/react'
import type { Side, OpenChangeReason } from '@floating-ui/react'

import {
  TIP_GAP,
  TOOLTIP_DELAY,
  TIP_ARROW_EDGE,
  TIP_PLACEMENTS,
  TIP_ARROW_HEIGHT,
  TIP_EDGE_PADDING,
} from './Tooltip.constants'
import type { TipHandle, TooltipPlacement, TipPositionOptions } from './Tooltip.types'
import { raiseTip } from './Tooltip.utils'

/**
 * Место подсказки у элемента и стрелка к нему - Floating UI: зазор, переворот на другую сторону
 * у края окна, сдвиг вдоль края, а стрелка при сдвиге остаётся у элемента. Сама подсказка - в
 * верхнем слое (popover="hint"): над окнами Modal и панелями, открытыми там же. Открытую
 * (:popover-open) Floating UI считает от окна, а не от предка с transform или backdrop-filter.
 * reference - элемент снаружи (метка графика); без него элемент даёт context.refs.setReference.
 * inline - элемент переносится со строки на строку, и место считается от его строки, а не от общей рамки.
 */
export const useTipPosition = ({
  open,
  onOpenChange,
  placement,
  reference,
  inline: isInline = false,
}: TipPositionOptions): TipHandle => {
  // Стрелка - состоянием, а не ref: появилась - Floating UI пересчитывает и её место.
  const [arrowNode, setArrowNode] = useState<SVGSVGElement | null>(null)
  const {
    context,
    floatingStyles,
    placement: actual,
  } = useFloating({
    open,
    placement: TIP_PLACEMENTS[placement],
    strategy: 'fixed',
    // Место - через left и top: transform остаётся появлению (translate в стилях).
    transform: false,
    whileElementsMounted: autoUpdate,
    middleware: [
      isInline && inline(),
      offset(TIP_ARROW_HEIGHT + TIP_GAP),
      flip({ padding: TIP_EDGE_PADDING }),
      shift({ padding: TIP_EDGE_PADDING }),
      arrow({ element: arrowNode, padding: TIP_ARROW_EDGE }),
    ],
    ...(onOpenChange && { onOpenChange }),
    ...(reference !== undefined && { elements: { reference } }),
  })
  const { refs } = context

  // В верхний слой - до первого замера: закрытая панель (display: none) мерилась бы нулём, и
  // подсказка встала бы в угол окна. Нельзя прямо сейчас (raiseTip) - следующей задачей: микрозадача
  // выполнилась бы ещё внутри закрытия меню.
  const attachFloating = useCallback(
    (node: HTMLElement | null) => {
      if (!node) return

      const show = () => {
        const isShown = raiseTip(node)

        if (isShown) refs.setFloating(node)

        return isShown
      }
      const timer = show() ? undefined : window.setTimeout(show)

      return () => {
        window.clearTimeout(timer)
        refs.setFloating(null)
      }
    },
    [refs],
  )

  return {
    context,
    floatingStyles,
    side: actual.split('-')[0] as Side,
    attachArrow: setArrowNode,
    attachFloating,
  }
}

/**
 * Показ и скрытие подсказки у кнопки: наведение мышью с задержкой, фокус с клавиатуры (фокус
 * мышью - нет: подсказка нужна тому, кто идёт по Tab), Esc. Внутри TooltipGroup соседняя
 * подсказка после только что закрытой открывается сразу. disabled - молчать: подсказка
 * повторила бы то, что и так видно целиком.
 */
export const useTooltip = (
  placement: TooltipPlacement,
  { disabled, inline }: { disabled: boolean; inline: boolean },
) => {
  const [open, setOpen] = useState(false)
  // Нажатие гасит подсказку до ухода с элемента: задержка, начатая до щелчка, не зажжёт её
  // после, и кнопка, открывшая меню, не прячет его под своей подписью.
  const [pressed, setPressed] = useState(false)
  const enabled = !disabled

  const handleOpenChange = useCallback(
    (next: boolean, _event?: Event, reason?: OpenChangeReason) => {
      if (next && pressed && reason === 'hover') return
      setOpen(next)
    },
    [pressed],
  )

  const isOpen = open && enabled
  const tip = useTipPosition({
    open: isOpen,
    onOpenChange: handleOpenChange,
    placement,
    inline,
  })
  const { context } = tip
  const { refs } = context
  const { hasProvider, delayRef, isInstantPhase } = useNextDelayGroup(context, { enabled })
  const hover = useHover(context, {
    enabled,
    mouseOnly: true,
    // Задержку группы читают в момент наведения: она меняется без новой отрисовки.
    delay: () => (hasProvider ? delayRef.current : TOOLTIP_DELAY),
  })
  const focus = useFocus(context, { enabled })
  // Esc идёт дальше: окно Modal под подсказкой закрывается тем же нажатием.
  const dismiss = useDismiss(context, { enabled, outsidePress: false, bubbles: true })
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss])

  // Ref-колбэк постоянный: новый на каждой отрисовке снимал бы и ставил элемент заново.
  const setReference = useCallback((node: HTMLElement | null) => refs.setReference(node), [refs])

  const handlePointerDown = () => {
    setPressed(true)
    setOpen(false)
  }

  return {
    tip,
    isOpen,
    isInstant: isInstantPhase,
    setReference,
    referenceProps: getReferenceProps({
      onPointerDown: handlePointerDown,
      onPointerLeave: () => setPressed(false),
    }),
    floatingProps: getFloatingProps(),
  }
}
