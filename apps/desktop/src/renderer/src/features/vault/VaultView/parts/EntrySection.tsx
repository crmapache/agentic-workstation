import { FolderPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../VaultView.module.scss'
import type { EntrySectionProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'
import { EntryTiles } from './EntryTiles'
import { FolderGroup } from './FolderGroup'

/**
 * Раздел записей: «This project» или «Everywhere». Сверху папки раздела, под ними записи без
 * папки; New folder - папка в этом разделе.
 */
export const EntrySection = ({ scope, groups, projectPath, isSearching }: EntrySectionProps) => {
  const { t } = useTranslation()
  const openFolder = useVaultStore((store) => store.openFolder)
  const count =
    groups.loose.length + groups.folders.reduce((sum, group) => sum + group.entries.length, 0)
  const isEmpty = count === 0 && groups.folders.length === 0
  const emptyText = isSearching ? t('vault.noMatches') : t(`vault.sectionEmpty.${scope}`)

  return (
    <Section
      title={t(`vault.sections.${scope}`)}
      count={count || undefined}
      description={isEmpty ? emptyText : undefined}
      actions={
        <Button
          size="sm"
          variant="ghost"
          icon={FolderPlus}
          onClick={() => openFolder(projectPath, scope, null)}>
          {t('vault.folders.new')}
        </Button>
      }>
      {!isEmpty && (
        <div className={styles.section}>
          {groups.folders.map((group) => (
            <FolderGroup
              key={group.folder.id}
              group={group}
              projectPath={projectPath}
              isSearching={isSearching}
            />
          ))}
          {groups.loose.length > 0 && (
            <EntryTiles
              entries={groups.loose}
              projectPath={projectPath}
              isSearching={isSearching}
            />
          )}
        </div>
      )}
    </Section>
  )
}
