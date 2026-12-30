import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { SPENDING_SPANS } from '../SharingPane.constants'
import styles from '../SharingPane.module.scss'
import type { KeySpendingProps } from '../SharingPane.types'
import { tokensLabel, spendingRows } from '../SharingPane.utils'

/**
 * Сколько токенов ушло по ключу: сегодня, за 30 дней и всего - коротко, как счётчик под полем
 * чата. Точные числа и сколько было ответов - в подсказке.
 */
export const KeySpending = ({ sharedKey }: KeySpendingProps) => {
  const { t } = useTranslation()

  return (
    <Tooltip
      label={t('sharing.keys.tokens')}
      details={{ rows: spendingRows(t, sharedKey), note: t('sharing.keys.tokensNote') }}
      placement="top">
      <span className={styles.spending} tabIndex={0}>
        <span>{t('sharing.keys.tokens')}</span>
        {SPENDING_SPANS.map((span) => (
          <span key={span}>
            <span className={clsx(styles.amount, sharedKey[span].tokens > 0 && styles.spent)}>
              {tokensLabel(sharedKey[span].tokens)}
            </span>{' '}
            {t(`sharing.keys.spans.${span}`)}
          </span>
        ))}
      </span>
    </Tooltip>
  )
}
