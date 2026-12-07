import type { VaultModalsProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'
import { EntryModal } from '../../EntryModal/EntryModal'

/**
 * Окно записи, какое открыто, - только в своём проекте. Запись удалили, пока окно было открыто
 * (облако, ИИ), - окна нет. Ключ - проект и запись: другая запись - новое окно, и открытое
 * «глазом» у прошлой не переживает смены.
 */
export const VaultModals = ({ view }: VaultModalsProps) => {
  const panel = useVaultStore((store) => store.panel)

  if (!panel || panel.projectPath !== view.projectPath || !view.available) return null

  if (panel.kind === 'new') {
    return <EntryModal key={`${view.projectPath}:new`} view={view} entry={null} />
  }

  const entry = view.entries.find((item) => item.id === panel.id)

  return entry ? (
    <EntryModal key={`${view.projectPath}:${entry.id}`} view={view} entry={entry} />
  ) : null
}
