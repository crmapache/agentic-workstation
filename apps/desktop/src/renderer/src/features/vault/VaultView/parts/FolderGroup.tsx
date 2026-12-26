import { useState } from 'react'
import { Plus, Folder, FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Disclosure } from '@agentic-workstation/ui/Disclosure'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import { FOLDER_ICON_SIZE, FOLDER_ICON_STROKE } from '../VaultView.constants'
import styles from '../VaultView.module.scss'
import type { FolderGroupProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'
import { EntryTiles } from './EntryTiles'
import { FolderMenu } from './FolderMenu'

/**
 * Папка в разделе: строка с именем и числом записей раскрывает её плитки, «+» начинает запись
 * сразу в этой папке, «⋯» - переименовать или удалить. Пока идёт поиск, папка раскрыта: найденное
 * в ней должно быть на виду.
 */
export const FolderGroup = ({ group, projectPath, isSearching }: FolderGroupProps) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(true)
  const openNew = useVaultStore((store) => store.openNew)
  const { folder, entries } = group
  const isExpanded = isOpen || isSearching
  const Icon = isExpanded ? FolderOpen : Folder

  return (
    <div className={styles.folder}>
      <div className={styles.folderHead}>
        <Disclosure
          size="md"
          expanded={isExpanded}
          disabled={isSearching}
          onClick={() => setIsOpen(!isOpen)}>
          <Icon
            className={styles.folderIcon}
            size={FOLDER_ICON_SIZE}
            strokeWidth={FOLDER_ICON_STROKE}
            aria-hidden
          />
          <span className={styles.folderName}>{folder.name}</span>
          <span className={styles.folderCount}>{entries.length}</span>
        </Disclosure>
        <IconButton
          icon={Plus}
          size="sm"
          label={t('vault.folders.newEntry', { name: folder.name })}
          onClick={() => openNew(projectPath, { scope: folder.scope, folder: folder.id })}
        />
        <FolderMenu group={group} projectPath={projectPath} />
      </div>
      {isExpanded && (
        <div className={styles.folderBody}>
          {entries.length > 0 ? (
            <EntryTiles entries={entries} projectPath={projectPath} isSearching={isSearching} />
          ) : (
            <p className={styles.folderEmpty}>{t('vault.folders.empty')}</p>
          )}
        </div>
      )}
    </div>
  )
}
