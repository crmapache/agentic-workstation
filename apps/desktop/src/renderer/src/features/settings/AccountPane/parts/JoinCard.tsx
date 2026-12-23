import { MonitorSmartphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { Spinner } from '@agentic-workstation/ui/Spinner'

import styles from '../AccountPane.module.scss'
import type { StepCardProps } from '../AccountPane.types'
import { refusalText, spacedNumber } from '../AccountPane.utils'
import { useAccountActions } from '../../../../state/account.queries'
import { RecoveryKeyForm } from './RecoveryKeyForm'

/**
 * Второй компьютер: число, которое должно стоять и на первом, и ключ восстановления, если первого
 * рядом нет. Другой компьютер ещё не ответил - видно, что ждём; сказал «нет» - видно это.
 */
export const JoinCard = ({ step }: StepCardProps<'joining'>) => {
  const { t } = useTranslation()
  const { useRecoveryKey: unlock, cancel } = useAccountActions()
  const name = step.from ?? t('account.join.other')

  return (
    <Card>
      <div className={styles.step}>
        <MonitorSmartphone className={styles.stepIcon} aria-hidden />
        <h3 className={styles.title}>{t('account.join.title')}</h3>
        <p className={styles.text}>
          {step.number ? t('account.join.compare', { name }) : t('account.join.text')}
        </p>
        {step.number && <p className={styles.number}>{spacedNumber(step.number)}</p>}
        {!step.number && !step.isDenied && (
          <span className={styles.waiting}>
            <Spinner label={t('account.join.waiting')} />
            {t('account.join.waiting')}
          </span>
        )}
        {step.isDenied && (
          <p role="alert" className={styles.bad}>
            {t('account.join.denied')}
          </p>
        )}
        <div className={styles.or}>
          <span>{t('account.join.or')}</span>
        </div>
        <RecoveryKeyForm
          submitLabel={t('account.join.unlock')}
          onSubmit={async (key) => refusalText(t, await unlock(key))}
        />
        <Button variant="ghost" onClick={() => void cancel()}>
          {t('common.cancel')}
        </Button>
      </div>
    </Card>
  )
}
