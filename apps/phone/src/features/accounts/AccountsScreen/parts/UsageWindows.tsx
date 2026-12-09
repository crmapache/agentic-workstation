import { useTranslation } from 'react-i18next'

import type { AccountWire } from '@agentic-workstation/remote-protocol/machine-wire-types'
import { ProgressBar } from '@agentic-workstation/ui/ProgressBar'
import { levelTone } from '@agentic-workstation/ui/RingMeter.utils'

import styles from '../AccountsScreen.module.scss'
import { useNow } from '../../../../lib/now.hooks'
import { momentText, remainingText } from '../../../../lib/time.utils'
import { windowNow, usageShare, percentText, windowLabel } from '../../../../lib/usage.utils'

/**
 * Лимиты аккаунта: окно за окном - сколько израсходовано и через сколько сбросится, доплата сверх
 * тарифа и отказ лимита. Цифр нет (не вошёл, ещё не узнали) - ничего. Срок сброса - обратным
 * отсчётом, как в окне IDE, а не датой: выбирая аккаунт, важно, сколько ждать, а не какого
 * числа. Строкой под полосой: рядом с процентом в ширину телефона он не влезал, и подпись окна
 * ломалась надвое.
 * Тон полосы - той же шкалой, что у экрана аккаунтов окна IDE: уровень сервера или процент.
 */
export const UsageWindows = ({ account, offset }: { account: AccountWire; offset: number }) => {
  const { t } = useTranslation()
  const now = useNow(60_000)
  const { usage } = account

  return (
    <>
      {usage?.windows.map((window) => {
        const { percent, resetsAt } = windowNow(window, now, offset)

        return (
          <div key={`${window.group}|${window.model}`} className={styles.window}>
            <div className={styles.windowHead}>
              <span className={styles.windowLabel}>{windowLabel(t, window)}</span>
              <span className={styles.windowValue}>{percentText(percent)}</span>
            </div>
            <ProgressBar
              label={windowLabel(t, window)}
              value={usageShare(percent)}
              tone={levelTone(percent, window.severity ?? '')}
            />
            {resetsAt !== null && (
              <span className={styles.windowReset}>
                {t('accounts.resets', { time: remainingText(t, resetsAt - now) })}
              </span>
            )}
          </div>
        )
      })}
      {usage && usage.extra !== null && (
        <p className={styles.note}>{t('accounts.extra', { percent: percentText(usage.extra) })}</p>
      )}
      {account.refusedUntil !== null && (
        <p className={styles.warning}>
          {t('accounts.refusedUntil', { when: momentText(account.refusedUntil - offset, now) })}
        </p>
      )}
    </>
  )
}
