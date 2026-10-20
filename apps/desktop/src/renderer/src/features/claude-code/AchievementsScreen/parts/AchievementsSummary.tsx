import { useMemo } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import styles from '../AchievementsScreen.module.scss'
import type { AchievementsSummaryProps } from '../AchievementsScreen.types'
import { standingText } from '../../achievement-words.utils'
import { ROMAN, TIER_PAINTS } from '../../achievements.constants'
import { closest, summarize } from '../../achievements.utils'

/**
 * Шапка экрана ачивок: сколько законченных (с этого экран начинает - начатых на лестницах
 * почти все уже через месяц), разброс по тирам от I к V и ближайшая к следующей планке.
 */
export const AchievementsSummary = ({ groups }: AchievementsSummaryProps) => {
  const { t } = useTranslation()
  const summary = useMemo(() => summarize(groups), [groups])
  const nearest = useMemo(() => closest(groups), [groups])
  const tiers = Array.from({ length: TIER_PAINTS }, (_, index) => index + 1)

  return (
    <Card>
      <div className={styles.summary}>
        <span className={styles.summaryCount}>
          <span className={styles.figure}>
            {summary.completed}
            <span className={styles.figureDim}>
              {t('claudeCode.stats.tiles.ofTotal', { count: summary.total })}
            </span>
          </span>
          <span className={styles.caption}>{t('claudeCode.stats.achievements.done')}</span>
        </span>
        <span className={styles.spread}>
          <span className={styles.spreadRow}>
            <span>{t('claudeCode.stats.achievements.spread')}</span>
            <span className={styles.spreadBar}>
              {tiers.map((tier) => (
                <span
                  key={tier}
                  className={clsx(styles.spreadPart, styles[`paint${tier}`])}
                  // eslint-disable-next-line no-restricted-syntax -- ширина - доля ачивок на тире
                  style={{
                    width: `${((summary.spread[tier] ?? 0) / Math.max(1, summary.total)) * 100}%`,
                  }}
                />
              ))}
            </span>
          </span>
          <span className={styles.legend}>
            {tiers.map((tier) => (
              <span key={tier} className={clsx(styles.legendItem, styles[`paint${tier}`])}>
                {t('claudeCode.stats.achievements.spreadCount', {
                  tier: ROMAN[tier] ?? '',
                  count: summary.spread[tier] ?? 0,
                })}
              </span>
            ))}
            <span>
              {t('claudeCode.stats.achievements.lockedCount', { count: summary.spread[0] ?? 0 })}
            </span>
          </span>
        </span>
        {nearest && (
          <span className={styles.closest}>
            <span className={styles.caption}>{t('claudeCode.stats.achievements.closest')}</span>
            <span className={styles.closestName}>
              {t(`claudeCode.stats.achievements.items.${nearest.id}.name`)}
            </span>
            <span className={styles.closestNote}>{standingText(nearest, t)}</span>
          </span>
        )}
      </div>
    </Card>
  )
}
