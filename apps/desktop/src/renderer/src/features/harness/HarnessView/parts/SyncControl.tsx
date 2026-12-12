import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Spinner } from '@agentic-workstation/ui/Spinner'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../HarnessView.module.scss'
import type { SyncControlProps } from '../HarnessView.types'
import { useHarnessActions } from '../../harness.queries'

/**
 * Кнопка Sync (ADR 0185): число - сколько ждёт ИИ (новое и изменённое, по одному на
 * содержимое), подсказка - из чего оно. Идёт Sync - ход и «Stop»; описывать нечего - кнопка
 * гаснет: скан и так свежий, а ИИ звать незачем.
 */
export const SyncControl = ({ state }: SyncControlProps) => {
  const { t } = useTranslation()
  const actions = useHarnessActions(state.projectPath)
  const { added, changed } = state.pending
  const count = added + changed

  if (state.sync.status === 'running') {
    return (
      <div className={styles.syncRunning}>
        <Spinner />
        <span className={styles.syncProgress}>{t('harness.sync.running', state.sync)}</span>
        <Button size="md" variant="ghost" onClick={actions.cancel}>
          {t('harness.sync.stop')}
        </Button>
      </div>
    )
  }

  return (
    <Tooltip
      label={count ? t('harness.sync.pending', { added, changed }) : t('harness.sync.upToDate')}>
      <Button
        variant={count ? 'primary' : 'secondary'}
        icon={RefreshCw}
        disabled={count === 0 || actions.starting}
        onClick={actions.sync}>
        {count ? t('harness.sync.buttonCount', { count }) : t('harness.sync.button')}
      </Button>
    </Tooltip>
  )
}
