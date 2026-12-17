import { Pencil, Trash2, Ellipsis } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { FolderMenuProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'

/** «⋯» папки: переименовать или удалить (записи остаются в разделе, без папки). */
export const FolderMenu = ({ group, projectPath }: FolderMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const openFolder = useVaultStore((store) => store.openFolder)
  const openDeleteFolder = useVaultStore((store) => store.openDeleteFolder)
  const { folder } = group
  const label = t('vault.folders.menu', { name: folder.name })

  const handle = (action: () => void) => () => {
    popover.close()
    action()
  }

  return (
    <>
      <IconButton {...popover.triggerProps} icon={Ellipsis} size="sm" label={label} />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={label} autoFocus>
            <MenuItem
              icon={Pencil}
              label={t('vault.folders.rename')}
              onSelect={handle(() => openFolder(projectPath, folder.scope, folder.id))}
            />
            <MenuItem
              icon={Trash2}
              danger
              label={t('vault.folders.delete')}
              onSelect={handle(() => openDeleteFolder(projectPath, folder.id))}
            />
          </Menu>
        )}
      </Popover>
    </>
  )
}
