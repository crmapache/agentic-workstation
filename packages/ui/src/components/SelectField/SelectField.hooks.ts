import type { MouseEvent, PointerEvent } from 'react'
import { useRef } from 'react'

/**
 * Нажатие по подписи поля. Браузер передаёт щелчок по подписи кнопке, а открытый список к этому
 * моменту уже закрылся как щелчок мимо (подпись вне панели): кнопка открывала его снова, и
 * список не закрывался щелчком по подписи. Поэтому подпись открытого поля только закрывает его,
 * а закрытого - открывает, как сама кнопка. Открыт ли список, видно по aria-expanded кнопки в
 * момент нажатия: к щелчку панель уже спрятана.
 */
export const useLabelPress = () => {
  const pressedOpen = useRef(false)

  const handlePointerDown = (event: PointerEvent<HTMLLabelElement>) => {
    pressedOpen.current = event.currentTarget.control?.getAttribute('aria-expanded') === 'true'
  }

  const handleClick = (event: MouseEvent<HTMLLabelElement>) => {
    if (pressedOpen.current) event.preventDefault()

    pressedOpen.current = false
  }

  return { onPointerDown: handlePointerDown, onClick: handleClick }
}
