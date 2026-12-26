import type { MouseEvent } from 'react'

import type { SecretScope, SecretsView, SecretEntryView } from '@shared/secrets'

import type { FolderGroup, SectionGroups } from '../vault.types'
import type { DragPoint, ReorderView } from '../../../lib/reorder-drag.types'

export type EntrySectionProps = {
  scope: SecretScope
  groups: SectionGroups
  projectPath: string
  /** Идёт поиск: пустой раздел - «нет совпадений», а не «пока пусто». */
  isSearching: boolean
}

export type EntryTilesProps = {
  entries: SecretEntryView[]
  projectPath: string
  /** Идёт поиск: видна часть группы, и место среди найденного ничего не значит - плитки не носят. */
  isSearching: boolean
}

export type EntryTileProps = {
  entry: SecretEntryView
  /** Её окно открыто. */
  selected: boolean
  movable: boolean
  /** Картина жеста сетки: несут ли эту плитку и на сколько она сдвинута. */
  view: ReorderView<DragPoint>
  register: (id: string, node: HTMLDivElement | null) => void
  onPress: (event: MouseEvent<HTMLDivElement>, id: string) => void
  onOpen: () => void
  onFavorite: (favorite: boolean) => void
}

export type FolderGroupProps = {
  group: FolderGroup
  projectPath: string
  /** Идёт поиск: папка раскрыта, чтобы найденное было на виду. */
  isSearching: boolean
}

export type FolderMenuProps = { group: FolderGroup; projectPath: string }

export type VaultModalsProps = { view: SecretsView }

export type VaultBodyProps = { view: SecretsView; onCreate: () => void }
