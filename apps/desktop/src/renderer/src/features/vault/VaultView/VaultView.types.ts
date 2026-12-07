import type { SecretScope, SecretsView, SecretEntryView } from '@shared/secrets'

import type { FolderGroup, SectionGroups } from '../vault.types'

export type EntrySectionProps = {
  scope: SecretScope
  groups: SectionGroups
  projectPath: string
  /** Идёт поиск: пустой раздел - «нет совпадений», а не «пока пусто». */
  isSearching: boolean
}

export type EntryTilesProps = { entries: SecretEntryView[]; projectPath: string }

export type FolderGroupProps = {
  group: FolderGroup
  projectPath: string
  /** Идёт поиск: папка раскрыта, чтобы найденное было на виду. */
  isSearching: boolean
}

export type FolderMenuProps = { group: FolderGroup; projectPath: string }

export type VaultModalsProps = { view: SecretsView }

export type VaultBodyProps = { view: SecretsView; onCreate: () => void }
