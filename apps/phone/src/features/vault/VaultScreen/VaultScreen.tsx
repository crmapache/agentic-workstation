import { Search, FolderX, KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Section } from '@agentic-workstation/ui/Section'
import { TextField } from '@agentic-workstation/ui/TextField'

import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { ListGroup } from '../../../shell/ListGroup/ListGroup'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { useVaultScreen } from './VaultScreen.hooks'
import styles from './VaultScreen.module.scss'
import { EntryRow } from './parts/EntryRow'

/**
 * Хранилище проекта на телефоне (ADR 0260): записи проекта и общие, без значений. Ждущие человека
 * (ИИ завёл запись и просит вписать ключ) - первыми. Завести, удалить запись и поменять её сайты -
 * за компьютером; отсюда значения только вписывают.
 */
export const VaultScreen = ({ route }: { route: RouteOf<'vault'> }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const { project, desk, vault, query, setQuery, sections } = useVaultScreen(route)
  const data = vault.data

  const handleOpen = (entryId: string) => navigate({ ...route, name: 'vaultEntry', entryId })

  return (
    <Screen title={t('vault.title')} subtitle={project?.name} agentId={route.agentId}>
      {!desk && <EmptyState icon={KeyRound} title={t('vault.oldIde')} />}
      {desk && !data && !vault.isError && (
        <LinkWait agentId={route.agentId} label={t('vault.loading')} />
      )}
      {vault.isError && !data && (
        <LoadFailed error={vault.error} onRetry={() => void vault.refetch()} />
      )}
      {data && !data.available && <Notice tone="warning">{t('vault.noKeychain')}</Notice>}
      {data && data.entries.length === 0 && (
        <EmptyState icon={FolderX} title={t('vault.empty')} description={t('vault.emptyHint')} />
      )}
      {data && data.entries.length > 0 && sections && (
        <>
          <TextField
            size="touch"
            icon={Search}
            label={t('vault.search')}
            hideLabel
            placeholder={t('vault.search')}
            value={query}
            onChange={setQuery}
          />
          {sections.waiting.length > 0 && (
            <Section size="sm" title={t('vault.waiting')}>
              <ListGroup label={t('vault.waiting')}>
                {sections.waiting.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} onOpen={handleOpen} />
                ))}
              </ListGroup>
            </Section>
          )}
          {sections.rest.length > 0 && (
            <Section size="sm" title={t('vault.entries')}>
              <ListGroup label={t('vault.entries')}>
                {sections.rest.map((entry) => (
                  <EntryRow key={entry.id} entry={entry} onOpen={handleOpen} />
                ))}
              </ListGroup>
            </Section>
          )}
          {sections.waiting.length + sections.rest.length === 0 && (
            <p className={styles.note}>{t('vault.noMatch')}</p>
          )}
          {data.cut && <p className={styles.note}>{t('vault.cut')}</p>}
        </>
      )}
    </Screen>
  )
}
