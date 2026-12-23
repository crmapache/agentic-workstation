import { useTranslation } from 'react-i18next'

import { SYNC_GROUPS } from '@shared/settings-sync'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Switch } from '@agentic-workstation/ui/Switch'

import styles from '../AccountPane.module.scss'
import type { SyncCardProps } from '../AccountPane.types'
import rows from '../../SettingsDialog/SettingsDialog.module.scss'
import { SettingRow } from '../../SettingsDialog/parts/SettingRow'
import { clockLabel } from '../../../../lib/dates.utils'
import { useCloudActions } from '../../../../state/cloud.actions'
import { useClockFormat } from '../../../../state/ide-prefs.queries'
import { useSettingsSync, settingsSyncActions } from '../../../../state/settings-sync.queries'

/**
 * Что синхронизирует этот компьютер. Строка под подписью - состояние: ждёт, стоит или когда сверено.
 * После входа по почте - ещё и настройки группами (ADR 0280): ключ без почты их не возит. Вернуть
 * здешние, которые заменил аккаунт, можно и после выхода.
 */
export const SyncCard = ({ cloud, hasEmail = false }: SyncCardProps) => {
  const { t } = useTranslation()
  const clockFormat = useClockFormat()
  const { setEnabled } = useCloudActions()
  const { groups, replaced } = useSettingsSync()
  const isOn = cloud.status !== 'off'
  const state = cloud.failure
    ? t(`cloud.failure.${cloud.failure}`)
    : cloud.pending > 0
      ? t('cloud.pending', { count: cloud.pending })
      : cloud.status === 'synced' && cloud.lastSyncAt !== null
        ? t('cloud.lastSync', { when: clockLabel(cloud.lastSyncAt, clockFormat) })
        : cloud.status === 'offline'
          ? t('account.sync.offline')
          : undefined

  return (
    <Card title={t('account.sync.title')} description={state}>
      <div className={styles.column}>
        {replaced > 0 && (
          <Notice
            tone="info"
            role="note"
            closeLabel={t('account.sync.keepAccount')}
            onClose={() => void settingsSyncActions.keep()}
            actions={
              <Button size="sm" variant="tinted" onClick={() => void settingsSyncActions.restore()}>
                {t('account.sync.useMine')}
              </Button>
            }>
            {t('account.sync.replaced')}
          </Notice>
        )}
        <div className={rows.rows}>
          <SettingRow
            label={t('account.sync.here')}
            description={t(hasEmail ? 'account.sync.hereAll' : 'account.sync.hereHint')}>
            <Switch
              label={t('account.sync.here')}
              labelHidden
              checked={isOn}
              onChange={(enabled) => void setEnabled(enabled)}
            />
          </SettingRow>
          {hasEmail &&
            SYNC_GROUPS.map((group) => (
              <SettingRow
                key={group}
                label={t(`account.sync.groups.${group}.label`)}
                description={t(`account.sync.groups.${group}.hint`)}
                dimmed={!isOn || !groups[group]}>
                <Switch
                  label={t(`account.sync.groups.${group}.label`)}
                  labelHidden
                  disabled={!isOn}
                  checked={groups[group]}
                  onChange={(enabled) => void settingsSyncActions.setGroup(group, enabled)}
                />
              </SettingRow>
            ))}
        </div>
      </div>
    </Card>
  )
}
