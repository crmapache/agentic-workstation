import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../SettingsDialog.module.scss'
import { updateCheckNote } from '../SettingsDialog.utils'
import { useAppInfo } from '../../../../state/app-info.queries'
import { useUpdateCheck, useUpdateStatus } from '../../../../state/updates.queries'
import { SettingRow } from './SettingRow'
import { UpdateOfferRow } from './UpdateOfferRow'

/**
 * Раздел «Updates» (ADR 0239): какая версия стоит, проверка выпуска сейчас и новая версия с
 * кнопкой «обновить» - она здесь, пока её не поставят, даже когда уведомление в углу закрыто.
 * Состояние ведёт главный процесс; проверка по кнопке - та же, что раз в 10 минут.
 */
export const UpdatesPane = () => {
  const { t } = useTranslation()
  const { data: status } = useUpdateStatus()
  const version = useAppInfo().data?.version ?? ''
  const check = useUpdateCheck()
  // Пока качается и ставится, проверять незачем: новее той, что ставится, проверка не покажет.
  const isInstalling = status?.kind === 'downloading' || status?.kind === 'installing'

  return (
    <Section
      title={t('settings.sections.updates')}
      description={t('settings.updates.description')}
      help={
        <HelpButton
          label={t('settings.updates.helpLabel')}
          title={t('settings.sections.updates')}
          text={t('settings.updates.help')}
          closeLabel={t('common.close')}
        />
      }>
      <Card>
        <div className={styles.rows}>
          <SettingRow
            label={t('settings.updates.installed', { version })}
            description={updateCheckNote(t, check.data, check.isError)}>
            <Button
              variant="secondary"
              size="sm"
              disabled={check.isPending || isInstalling}
              onClick={() => check.mutate()}>
              {check.isPending ? t('settings.updates.checking') : t('settings.updates.check')}
            </Button>
          </SettingRow>
          {status && status.kind !== 'idle' && <UpdateOfferRow status={status} />}
        </div>
      </Card>
    </Section>
  )
}
