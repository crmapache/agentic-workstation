import { useTranslation } from 'react-i18next'

import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Modal } from '@agentic-workstation/ui/Modal'
import { Switch } from '@agentic-workstation/ui/Switch'

import { useCloudActions } from '../cloud.actions'
import { useCloudState } from '../../../state/cloud.queries'
import styles from './CloudModal.module.scss'
import type { CloudModalProps } from './CloudModal.types'
import { cloudIcon } from './CloudModal.utils'
import { AccountKey } from './parts/AccountKey'
import { CloudStatusLine } from './parts/CloudStatusLine'
import { UseKeyForm } from './parts/UseKeyForm'

/**
 * Облако IDE - досок трекера и хранилища: состояние, ключ аккаунта (показывает главный процесс -
 * окно ключа не видит) или новый аккаунт, если ключ пропал, выключатель синхронизации и чужой
 * ключ для второго компьютера. Как это устроено - за «?».
 */
export const CloudModal = ({ onClose }: CloudModalProps) => {
  const { t } = useTranslation()
  const { data: cloud } = useCloudState()
  const { setEnabled } = useCloudActions()

  if (!cloud) return null

  return (
    <Modal
      open
      icon={cloudIcon(cloud.status)}
      title={t('cloud.title')}
      closeLabel={t('common.close')}
      onClose={onClose}
      headerActions={
        <HelpButton
          label={t('cloud.help.label')}
          title={t('cloud.help.title')}
          text={t('cloud.help.text')}
          closeLabel={t('common.close')}
        />
      }>
      <div className={styles.body}>
        <CloudStatusLine cloud={cloud} />
        <AccountKey cloud={cloud} />
        <Switch
          label={t('cloud.enabled')}
          description={t('cloud.enabledHint')}
          checked={cloud.status !== 'off'}
          onChange={(enabled) => void setEnabled(enabled)}
        />
        <UseKeyForm />
      </div>
    </Modal>
  )
}
