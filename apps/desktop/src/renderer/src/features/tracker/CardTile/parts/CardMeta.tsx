import { Flag, Link, Repeat, CirclePlay, CalendarDays, AlarmClockOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../CardTile.module.scss'
import type { CardMetaProps } from '../CardTile.types'
import { useDueLabel, useRepeatLabel } from '../../tracker.hooks'
import { dueTone, priorityTone } from '../../tracker.utils'

/**
 * Метки карточки мягкими плашками под описанием: «в работе» первым (ADR 0158), срок (со знаком
 * повтора), приоритет, ссылка из описания хостом и «запуск в срок не ушёл». Сценарий с прогоном
 * сюда не входит - он подвалом (CardScenario, ADR 0183).
 */
export const CardMeta = ({ card, today, preview }: CardMetaProps) => {
  const { t } = useTranslation()
  const dueLabel = useDueLabel(card.due, today)
  const repeatLabel = useRepeatLabel()
  const priority = priorityTone(card.priority)
  const didNotStart = Boolean(card.scenario && card.autoRun && card.autoRunFailure)
  const link =
    preview.host &&
    (preview.more > 0
      ? t('tracker.card.links', { host: preview.host, count: preview.more })
      : preview.host)

  if (!card.doing && !card.due && !priority && !link && !didNotStart) return null

  return (
    <div className={styles.meta}>
      {card.doing && (
        <Badge tone="info" variant="soft" icon={CirclePlay}>
          {t('tracker.card.doing')}
        </Badge>
      )}
      {card.due && (
        <Badge tone={dueTone(card.due, today, card.done)} variant="soft" icon={CalendarDays}>
          {dueLabel}
          {card.repeat && (
            <Repeat
              className={styles.metaIcon}
              role="img"
              aria-label={t('tracker.repeat.badge', { rule: repeatLabel(card.repeat) })}
            />
          )}
        </Badge>
      )}
      {priority && (
        <Badge tone={priority} variant="soft" icon={Flag}>
          {t('tracker.priority.short', { level: card.priority })}
        </Badge>
      )}
      {link && (
        <Badge variant="soft" icon={Link}>
          {link}
        </Badge>
      )}
      {didNotStart && (
        <Badge tone="danger" variant="soft" icon={AlarmClockOff}>
          {t('tracker.autoRun.didNotStart')}
        </Badge>
      )}
    </div>
  )
}
