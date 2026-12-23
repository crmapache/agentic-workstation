import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'

import styles from '../AccountPane.module.scss'
import type { KeyCardProps } from '../AccountPane.types'
import { useCloudActions } from '../../../../state/cloud.actions'

/**
 * Ключ восстановления: показывает его системное окно главного процесса, окно IDE ключа не видит.
 * action - кнопка у правого края, children - под строкой: ввод другого ключа, пока почты нет.
 */
export const KeyCard = ({ cloud, action, children }: KeyCardProps) => {
  const { t } = useTranslation()
  const { showKey } = useCloudActions()

  return (
    <Card title={t('account.key.title')} description={t('account.key.description')}>
      <div className={styles.line}>
        <Button icon={KeyRound} disabled={!cloud.accountId} onClick={() => void showKey()}>
          {t('account.key.show')}
        </Button>
        <Badge variant="soft" tone={cloud.keySaved ? 'success' : 'warning'}>
          {t(cloud.keySaved ? 'account.key.saved' : 'account.key.notSaved')}
        </Badge>
        {action && <span className={styles.lineEnd}>{action}</span>}
      </div>
      {children}
    </Card>
  )
}
