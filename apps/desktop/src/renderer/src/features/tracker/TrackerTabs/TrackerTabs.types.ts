import type { MouseEvent } from 'react'

import type { TrackerList } from '@shared/tracker'

export type TrackerTabsProps = {
  lists: readonly TrackerList[]
  activeId: string | null
  /** Открыта вкладка нового листа: в ней выбирают шаблон. */
  isDrafting: boolean
  /** Лист, чьё имя дописывают прямо во вкладке; null - никакой. */
  namingId: string | null
  onActivate: (id: string) => void
  onDraft: () => void
  onCancelDraft: () => void
  onNamed: (id: string, title: string | null) => void
}

export type TrackerTabProps = {
  list: TrackerList
  active: boolean
  naming: boolean
  lifted: boolean
  offset: number | null
  register: (id: string, node: HTMLDivElement | null) => void
  onPress: (event: MouseEvent<HTMLDivElement>, id: string) => void
  onActivate: (id: string) => void
  onNamed: (id: string, title: string | null) => void
  onMenu: (anchor: HTMLElement, id: string) => void
}

export type TabMenuProps = {
  listId: string
  anchor: HTMLElement
  /** Порядок вкладок: сдвиг на шаг считается по нему. */
  order: readonly string[]
  onClose: () => void
}
