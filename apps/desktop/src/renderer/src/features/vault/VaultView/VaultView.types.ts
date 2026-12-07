import type { SecretScope, SecretsView, SecretEntryView } from '@shared/secrets'

export type EntrySectionProps = {
  scope: SecretScope
  entries: SecretEntryView[]
  projectPath: string
  /** Идёт поиск: пустой раздел - «нет совпадений», а не «пока пусто». */
  isSearching: boolean
}

export type VaultModalsProps = { view: SecretsView }

export type VaultBodyProps = { view: SecretsView; onCreate: () => void }
