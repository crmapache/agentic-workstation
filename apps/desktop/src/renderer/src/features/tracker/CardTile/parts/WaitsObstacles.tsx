import { clsx } from 'clsx'
import { CircleCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../CardTile.module.scss'
import type { WaitsObstaclesProps } from '../CardTile.types'

/**
 * Обстоятельства ждущей карточки на доске (ADR 0297) - только на чтение: точка у того, чего ещё ждут,
 * кружок с галочкой у случившегося. Квадрата, как у подзадач, нет: он обещал бы, что его можно
 * нажать, а блок снимают осознанно - ИИ с записью в лог или человек в окне карточки (ObstacleList).
 * Нажатие по пункту - нажатие по плитке: открывает её окно.
 */
export const WaitsObstacles = ({ obstacles }: WaitsObstaclesProps) => {
  const { t } = useTranslation()

  return (
    <ul className={styles.obstacles} aria-label={t('tracker.card.obstacles')}>
      {obstacles.map((one) => (
        <li key={one.id} className={clsx(styles.obstacle, one.done && styles.obstacleDone)}>
          <span className={styles.obstacleMark}>
            {one.done ? (
              <CircleCheck
                className={styles.obstacleCheck}
                role="img"
                aria-label={t('tracker.cardModal.status.done')}
              />
            ) : (
              <span className={styles.obstacleDot} aria-hidden />
            )}
          </span>
          <span className={styles.obstacleText} data-case={letterCase(one.text)}>
            {one.text}
          </span>
        </li>
      ))}
    </ul>
  )
}
