import { useRef } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import styles from '../AchievementsScreen.module.scss'
import type { AchievementCardProps } from '../AchievementsScreen.types'
import { valueText } from '../../achievement-words.utils'
import { ROMAN } from '../../achievements.constants'
import { paintOf } from '../../achievements.utils'
import { AchievementBadge } from '../../AchievementBadge/AchievementBadge'
import { StatsShareButton } from '../../StatsShareButton/StatsShareButton'

/**
 * Одна ачивка: тир решает, как громко она нарисована. Пипсов - сколько планок у лестницы
 * (у вехи одна, у «Thanks» три), короткая лестница кончается краской верхнего тира.
 * Полоса - от взятой планки к следующей. Взятую можно сохранить картинкой.
 */
export const AchievementCard = ({ item, today }: AchievementCardProps) => {
  const { t } = useTranslation()
  const card = useRef<HTMLDivElement>(null)
  const name = t(`claudeCode.stats.achievements.items.${item.id}.name`)
  const paint = paintOf(item.tier, item.steps)
  const mark = !item.earned
    ? t('claudeCode.stats.achievements.locked')
    : item.steps === 1
      ? ''
      : (ROMAN[item.tier] ?? '')

  return (
    <div
      ref={card}
      className={clsx(styles.card, styles[`paint${paint}`], !item.earned && styles.locked)}>
      <Card>
        <div className={styles.cardBody}>
          <div className={styles.cardTop}>
            <AchievementBadge id={item.id} paint={paint} />
            <span className={styles.name}>{name}</span>
            {item.earned && (
              <StatsShareButton
                target={card}
                name={`claude-code-achievement-${item.id}-${today}`}
                label={t('claudeCode.stats.share.card', { name })}
                card
              />
            )}
            <span className={styles.tierMark}>{mark}</span>
          </div>
          <div className={styles.pips}>
            {Array.from({ length: item.steps }, (_, index) => (
              <span
                key={index}
                className={clsx(
                  styles.pip,
                  styles[`paint${paintOf(index + 1, item.steps)}`],
                  index < item.tier && styles.pipOn,
                )}
              />
            ))}
          </div>
          <span className={styles.hint}>
            {t(`claudeCode.stats.achievements.items.${item.id}.hint`)}
          </span>
          <div className={styles.cardBottom}>
            <span
              className={styles.track}
              role="progressbar"
              aria-label={t('claudeCode.stats.achievements.progress')}
              aria-valuenow={Math.round(item.progress * 100)}>
              <span
                className={styles.fill}
                // eslint-disable-next-line no-restricted-syntax -- ширина - пройденная доля
                style={{ width: `${Math.round(item.progress * 100)}%` }}
              />
            </span>
            <span className={styles.value}>{valueText(item, t)}</span>
          </div>
        </div>
      </Card>
    </div>
  )
}
