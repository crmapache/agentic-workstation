import { useRef, useEffect } from 'react'

import { AUTOFOCUS_SELECTOR } from '../Menu/Menu.constants'

/**
 * Открывает и закрывает нативный <dialog> вслед за open. showModal даёт верхний
 * слой, затемнение и недоступность остального окна, Esc закрывает сам браузер.
 * Фокус после открытия - элементу с data-autofocus, как у Modal и Menu: autoFocus кнопки не
 * срабатывает, React ставит его, пока окно ещё закрыто. Метки нет - выбор браузера: первое
 * поле или кнопка.
 */
export const useModalDialog = (open: boolean) => {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current

    if (!dialog) return
    if (!open && dialog.open) dialog.close()
    if (!open || dialog.open) return

    dialog.showModal()
    dialog.querySelector<HTMLElement>(AUTOFOCUS_SELECTOR)?.focus()
  }, [open])

  return ref
}
