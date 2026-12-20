/**
 * Поднять подсказку в верхний слой; false - сейчас нельзя. Браузер не показывает панель посреди
 * показа или закрытия другой: Esc в меню возвращает фокус кнопке ещё внутри закрытия, подсказка
 * кнопки просится на экран, и showPopover бросает InvalidStateError. Брошенное из ref уронило бы
 * всё дерево React - окно оставалось пустым.
 */
export const raiseTip = (node: HTMLElement): boolean => {
  if (node.matches(':popover-open')) return true

  try {
    node.showPopover()

    return true
  } catch (error) {
    if (error instanceof DOMException && error.name === 'InvalidStateError') return false

    throw error
  }
}
