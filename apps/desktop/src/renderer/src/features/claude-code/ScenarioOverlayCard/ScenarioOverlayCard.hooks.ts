import type { RefObject, KeyboardEvent } from 'react'
import { useEffect } from 'react'

import { OPEN_MENU } from './ScenarioOverlayCard.constants'

/**
 * Фокус и Esc карточки. Фокус при появлении уходит внутрь (если поле не взяло его само
 * autoFocus) - иначе Esc сразу после открытия ушёл бы мимо формы. Esc закрывает форму, только
 * когда внутри нет открытого меню: то закрывает браузер, и шаг назад не должен уносить ответы.
 */
export const useOverlayCard = (ref: RefObject<HTMLFormElement | null>, onClose: () => void) => {
  useEffect(() => {
    const card = ref.current

    if (card && !card.contains(document.activeElement)) card.focus()
  }, [ref])

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
    if (event.currentTarget.querySelector(OPEN_MENU)) return

    // Дальше по странице та же клавиша значит другое (остановить ход): форма её съедает.
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }

  return handleKeyDown
}
