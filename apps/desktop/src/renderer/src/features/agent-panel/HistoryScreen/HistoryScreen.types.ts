import type { Project } from '@shared/workspace'

import type { MenuItemProps } from '@agentic-workstation/ui/MenuItem.types'

export type RecentlyClosedProps = {
  project: Project
  /** Строка поиска в нижнем регистре: закрытые фильтруются по имени так же, как история. */
  needle: string
  now: number
}

export type HistoryRowProps = {
  /** Пункт меню строки: открыть разговор или вернуть вкладку. */
  item: MenuItemProps
  /** Подпись корзины для подсказки и скринридера: что именно удалится. */
  deleteLabel: string
  onDelete: () => void
}
