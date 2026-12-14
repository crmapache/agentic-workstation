import type { ReactNode } from 'react'

/** danger - необратимое (удалить, остановить, стереть ключ, выбросить правки); primary - обратимое. */
export type ConfirmTone = 'danger' | 'primary'

export type ConfirmDialogProps = {
  open: boolean
  title: string
  /** Что уходит: имя файла, разговора, подключения, команда. Целиком с переносом, ярче пояснения. */
  subject?: ReactNode | undefined
  /** Имя - путь или код: моноширинным (файл в корзину). */
  subjectCode?: boolean | undefined
  /** Что из этого выйдет. */
  note?: ReactNode | undefined
  /** Сверх пояснения: строки того, что уходит, крутилка. */
  children?: ReactNode | undefined
  /** Почему не вышло - красным под всем остальным; нет - строки нет. */
  error?: ReactNode | undefined
  cancelLabel: string
  confirmLabel: string
  /** По умолчанию danger. */
  tone?: ConfirmTone | undefined
  /** Подтверждение недоступно (идёт работа): Enter тоже ничего не делает. */
  confirmDisabled?: boolean | undefined
  /**
   * Фокус при открытии - у подтверждения (закрытие вкладки во время работы). Иначе у отмены:
   * Enter сразу после меню ничего не сотрёт (ADR 0155).
   */
  focusConfirm?: boolean | undefined
  onConfirm: () => void
  /** Закрыли без подтверждения: Esc, «Отмена». Закрыть после подтверждения - тоже вызывающему. */
  onClose: () => void
}
