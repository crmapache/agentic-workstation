import type { VaultModalsProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'
import { DeleteFolderDialog } from '../../DeleteFolderDialog/DeleteFolderDialog'
import { EntryModal } from '../../EntryModal/EntryModal'
import { FolderDialog } from '../../FolderDialog/FolderDialog'

/**
 * Окно записи или папки, какое открыто, - только в своём проекте. Запись или папку удалили, пока
 * окно было открыто (облако, ИИ), - окна нет. Ключ - проект и запись: другая запись - новое окно,
 * и открытое «глазом» у прошлой не переживает смены.
 */
export const VaultModals = ({ view }: VaultModalsProps) => {
  const panel = useVaultStore((store) => store.panel)

  if (!panel || panel.projectPath !== view.projectPath || !view.available) return null

  if (panel.kind === 'new') {
    return (
      <EntryModal key={`${view.projectPath}:new`} view={view} entry={null} place={panel.place} />
    )
  }

  if (panel.kind === 'folder') {
    const folder = panel.id ? view.folders.find((one) => one.id === panel.id) : null

    return folder === undefined ? null : (
      <FolderDialog
        key={`${view.projectPath}:folder:${panel.id ?? 'new'}`}
        scope={folder?.scope ?? panel.scope}
        folder={folder}
      />
    )
  }

  if (panel.kind === 'deleteFolder') {
    const folder = view.folders.find((one) => one.id === panel.id)

    return folder ? (
      <DeleteFolderDialog key={`${view.projectPath}:delete:${folder.id}`} folder={folder} />
    ) : null
  }

  const entry = view.entries.find((item) => item.id === panel.id)

  return entry ? (
    <EntryModal key={`${view.projectPath}:${entry.id}`} view={view} entry={entry} place={null} />
  ) : null
}
