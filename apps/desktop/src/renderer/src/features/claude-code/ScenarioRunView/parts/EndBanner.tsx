import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../ScenarioRunView.module.scss'
import type { EndBannerProps } from '../ScenarioRunView.types'
import { endWords, endDetails } from '../../scenarios-run.utils'
import { isResumable } from '../../scenarios-runs.utils'
import { useScenarioActions } from '../../scenarios.queries'

/**
 * Итог законченного прогона над лентой (стол ACC) и две двери из него. Кончившийся прогон - не
 * конец работы: остановленный или упавший подхватывается с места, а голова, помнящая всю ночь,
 * открывается обычным чатом - «а теперь заведи PR» - это фраза ей, а не карточка.
 */
export const EndBanner = ({ project, run }: EndBannerProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const canCarryOn = isResumable(run)

  const handleCarryOn = () => void actions.carryOn(run.id)

  const handleChat = () => void actions.openChat(run.id)

  return (
    <div className={clsx(styles.end, styles[run.state])}>
      <div className={styles.endText}>{endWords(t, run)}</div>
      {endDetails(t, run).map((line) => (
        <div key={line} className={styles.endDetail}>
          {line}
        </div>
      ))}
      {(canCarryOn || run.headConversationId) && (
        <div className={styles.endActions}>
          {canCarryOn && (
            <Tooltip label={t('claudeCode.scenarios.run.carryOnHint')}>
              <Button size="sm" variant="primary" onClick={handleCarryOn}>
                {t('claudeCode.scenarios.run.carryOn')}
              </Button>
            </Tooltip>
          )}
          {run.headConversationId && (
            <Tooltip label={t('claudeCode.scenarios.run.chatHint')}>
              <Button size="sm" variant={canCarryOn ? 'secondary' : 'primary'} onClick={handleChat}>
                {t('claudeCode.scenarios.run.chat')}
              </Button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  )
}
