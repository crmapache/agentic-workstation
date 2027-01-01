import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'

import { USAGE_TICK_MS, USAGE_STALE_MS } from '../usage.constants'
import {
  spentText,
  windowTone,
  windowLabel,
  windowPercent,
  formatRemaining,
  availableAgainAt,
} from '../usage.utils'
import { useNow } from '../../../lib/now.hooks'
import styles from './UsageWindows.module.scss'
import type { UsageWindowsProps } from './UsageWindows.types'

/**
 * Лимиты аккаунта строками: окно, полоса, процент и когда сбросится, у денег за месяц - сумма. Под ними - доплата,
 * когда аккаунт снова примет работу (упёрся в окно или CLI отказал по лимиту), и как давно
 * сняты цифры, если сервер давно не отвечал. Окно, чей сброс прошёл, - пустое: новое окно, а
 * не вчерашние цифры. Тон полосы - темп до сброса, тот же, что у кольца окна под полем.
 */
export const UsageWindows = ({ usage, refusedUntil }: UsageWindowsProps) => {
  const { t } = useTranslation()
  const now = useNow(true, USAGE_TICK_MS)
  const again = availableAgainAt(usage, now, refusedUntil)
  const age = now - usage.fetchedAt

  return (
    <div className={styles.usageWindows}>
      <div className={styles.grid}>
        {usage.windows.map((window) => {
          const percent = windowPercent(window, now)
          const tone = windowTone(window, now)
          const label = windowLabel(window, t)
          const resetsIn = window.resetsAt !== null ? window.resetsAt - now : 0

          return (
            <div key={`${window.group}:${window.model}`} className={styles.row}>
              <span className={styles.label}>{label}</span>
              <span className={styles.bar}>
                <ProgressBar value={Math.min(1, percent / 100)} tone={tone} label={label} />
              </span>
              <span className={clsx(styles.percent, styles[tone])}>
                {t('agentPanel.usage.percent', { value: Math.round(percent) })}
              </span>
              <span className={styles.reset}>
                {resetsIn > 0
                  ? t('agentPanel.usage.resetsIn', { time: formatRemaining(resetsIn) })
                  : spentText(window, t)}
              </span>
            </div>
          )
        })}
      </div>
      {usage.extra && (
        <div className={styles.note}>
          {usage.extra.percent === null
            ? t('agentPanel.usage.extra')
            : t('agentPanel.usage.extraPercent', { value: Math.round(usage.extra.percent) })}
        </div>
      )}
      {again !== null && (
        <div className={styles.alert}>
          {t('agentPanel.usage.backIn', { time: formatRemaining(again - now) })}
        </div>
      )}
      {age > USAGE_STALE_MS && (
        <div className={styles.note}>
          {t('agentPanel.usage.updated', { time: formatRemaining(age) })}
        </div>
      )}
    </div>
  )
}
