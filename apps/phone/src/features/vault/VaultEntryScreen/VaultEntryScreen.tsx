import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Notice } from '@agentic-workstation/ui/Notice'

import type { RouteOf } from '../../../lib/route.types'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { useVaultEntryScreen } from './VaultEntryScreen.hooks'
import styles from './VaultEntryScreen.module.scss'
import { EntryFacts } from './parts/EntryFacts'
import { EntryValues } from './parts/EntryValues'

/**
 * Запись хранилища на телефоне (ADR 0260): что за запись и поля под ввод значений. Прочитать пароль,
 * код или ключ отсюда нельзя - их нет на телефоне; вписать и заменить - можно, Save внизу под
 * пальцем. Стереть значение - за компьютером.
 */
export const VaultEntryScreen = ({ route }: { route: RouteOf<'vaultEntry'> }) => {
  const { t } = useTranslation()
  const { vault, entry, form, update, canSave, handleSave } = useVaultEntryScreen(route)
  const unavailable = vault.data?.available === false

  return (
    <Screen
      title={entry?.title ?? t('vault.entry')}
      subtitle={t('vault.title')}
      agentId={route.agentId}
      footer={
        entry && (
          <Button
            size="touch"
            variant="primary"
            disabled={!canSave || unavailable}
            onClick={handleSave}>
            {t('common.save')}
          </Button>
        )
      }>
      {!vault.data && !vault.isError && (
        <LinkWait agentId={route.agentId} label={t('vault.loading')} />
      )}
      {vault.isError && !vault.data && (
        <LoadFailed error={vault.error} onRetry={() => void vault.refetch()} />
      )}
      {vault.data && !entry && <EmptyState icon={KeyRound} title={t('vault.gone')} />}
      {unavailable && <Notice tone="warning">{t('vault.noKeychain')}</Notice>}
      {entry && form && (
        <div className={styles.page}>
          <EntryFacts entry={entry} />
          <EntryValues entry={entry} form={form} update={update} />
          <p className={styles.note}>{t('vault.privacy')}</p>
        </div>
      )}
    </Screen>
  )
}
