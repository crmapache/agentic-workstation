import type { RefObject } from 'react'

import type { ChatOwner } from '../editor-chat'
import type { MenuPoint } from '../EditorContextMenu/EditorContextMenu.types'

/** Строки исходника, с какой по какую (с 1, включительно). */
export type LineSpan = { from: number; to: number }

/**
 * Что было под мышью, когда открыли меню просмотра: всё снято в момент нажатия - меню забирает
 * фокус, а лист за ним может перерисоваться от набора.
 */
export type PreviewMenuTarget = {
  /** Точка от угла просмотра - там встаёт меню. */
  at: MenuPoint
  /** Выделенный на листе текст и строки исходника под ним; null - выделения не было. */
  selection: { text: string; lines: LineSpan } | null
  /** Строка исходника блока под мышью: туда ведёт «Show in Editor» без выделения. */
  line: number | null
  /** Адрес ссылки под мышью, как он написан в файле; null - не ссылка. */
  link: string | null
  /** Текст блока кода под мышью; null - не код. */
  code: string | null
}

export type PreviewContextMenuProps = {
  owner: ChatOwner
  /** Что под мышью; null - меню закрыто. */
  target: PreviewMenuTarget | null
  /** Лист просмотра: «Select All» выделяет его. */
  sheetRef: RefObject<HTMLElement | null>
  /** Строки исходника - для «Copy as Markdown». */
  sourceLines: () => readonly string[]
  onClose: () => void
}
