import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import { failureText } from '../../state/commands.utils'
import styles from './LoadFailed.module.scss'

/**
 * Чтение по команде не вышло: слова отказа IDE на месте данных и «повторить» под пальцем. Экран
 * не делает вид, что данных просто нет.
 */
export const LoadFailed = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => {
  const { t } = useTranslation()

  return (
    <div className={styles.failed}>
      <p className={styles.error}>{failureText(t, error)}</p>
      <Button size="touch" onClick={onRetry}>
        {t('history.retry')}
      </Button>
    </div>
  )
}
