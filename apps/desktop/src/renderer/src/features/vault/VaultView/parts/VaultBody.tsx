import { useState } from 'react'
import { Plus, Search, KeyRound, FolderPlus, LockKeyhole } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../VaultView.module.scss'
import type { VaultBodyProps } from '../VaultView.types'
import { useVaultStore } from '../../vault.store'
import { groupByFolder } from '../../vault.utils'
import { EntrySection } from './EntrySection'

/**
 * Страница вида: поиск и записи разделами - своего проекта и общие (в Home - только общие), в
 * каждом разделе папки и записи без папки. Без связки ключей хранилище ничего не пишет - вместо
 * страницы об этом и сказано.
 */
export const VaultBody = ({ view, onCreate }: VaultBodyProps) => {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const openFolder = useVaultStore((store) => store.openFolder)
  const isSearching = query.trim() !== ''

  if (!view.available) {
    return (
      <EmptyState
        icon={LockKeyhole}
        title={t('vault.unavailable.title')}
        description={t('vault.unavailable.description')}
      />
    )
  }

  if (view.entries.length === 0 && view.folders.length === 0) {
    return (
      <EmptyState
        icon={KeyRound}
        title={t('vault.empty.title')}
        description={t('vault.empty.description')}
        action={
          <div className={styles.emptyActions}>
            <Button variant="primary" icon={Plus} onClick={onCreate}>
              {t('vault.newEntry')}
            </Button>
            <Button
              variant="secondary"
              icon={FolderPlus}
              onClick={() =>
                openFolder(view.projectPath, view.isHome ? 'everywhere' : 'project', null)
              }>
              {t('vault.folders.new')}
            </Button>
          </div>
        }
      />
    )
  }

  return (
    <>
      <div className={styles.search}>
        <TextField
          icon={Search}
          label={t('vault.search')}
          hideLabel
          placeholder={t('vault.search')}
          value={query}
          onChange={setQuery}
        />
      </div>
      {!view.isHome && (
        <EntrySection
          scope="project"
          groups={groupByFolder(view.entries, view.folders, 'project', query)}
          projectPath={view.projectPath}
          isSearching={isSearching}
        />
      )}
      <EntrySection
        scope="everywhere"
        groups={groupByFolder(view.entries, view.folders, 'everywhere', query)}
        projectPath={view.projectPath}
        isSearching={isSearching}
      />
    </>
  )
}
