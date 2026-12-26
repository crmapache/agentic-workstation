import {
  Flag,
  Link,
  Repeat,
  LockOpen,
  CircleDot,
  CirclePlay,
  CalendarDays,
  AlarmClockOff,
  MessageCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../CardTile.module.scss'
import type { CardMetaProps } from '../CardTile.types'
import { useDueLabel, useRepeatLabel } from '../../tracker.hooks'
import { dueTone, dueInDay, priorityTone } from '../../tracker.utils'
import { CardRefButton } from './CardRefButton'

/**
 * Метки карточки мягкими плашками под описанием: «в работе» первым (ADR 0158), «Unblocks» с
 * номерами тех, кто её ждёт (ADR 0230: пока она не сделана, они стоят), срок (со знаком повтора),
 * приоритет, ссылка из описания хостом, открытые пункты с ближайшим сроком проверки тем же тоном,
 * что срок карточки (ADR 0237: свой срок, срок карточки он не трогает), сколько комментариев (ADR
 * 0236; значок - круглый: у квадратного хвостик тянет рисунок ниже середины метки) и «запуск в срок
 * не ушёл». В дне недельного листа от срока остаётся то, чего шапка дня не
 * говорит (dueInDay). Сценарий с прогоном сюда не
 * входит - он подвалом (CardScenario, ADR 0183).
 */
export const CardMeta = ({ card, today, preview, inDay }: CardMetaProps) => {
  const { t } = useTranslation()
  const dueLabel = useDueLabel(card.due, today)
  const due = inDay ? dueInDay(card, today) : card.due && 'whole'
  const checkLabel = useDueLabel(card.checks.next, today)
  const repeatLabel = useRepeatLabel()
  const priority = priorityTone(card.priority)
  const didNotStart = Boolean(card.scenario && card.autoRun && card.autoRunFailure)
  const holds = card.done ? [] : card.unblocks.filter((one) => !one.done)
  const link =
    preview.host &&
    (preview.more > 0
      ? t('tracker.card.links', { host: preview.host, count: preview.more })
      : preview.host)

  if (
    !card.doing &&
    holds.length === 0 &&
    !due &&
    !priority &&
    !link &&
    !didNotStart &&
    card.comments === 0 &&
    card.checks.open === 0
  )
    return null

  return (
    <div className={styles.meta}>
      {card.doing && (
        <Badge tone="info" variant="soft" icon={CirclePlay}>
          {t('tracker.card.doing')}
        </Badge>
      )}
      {holds.length > 0 && (
        <Badge tone="accent" variant="soft" icon={LockOpen}>
          {t('tracker.card.unblocks')}
          {holds.map((one) => (
            <CardRefButton key={one.id} target={one} />
          ))}
        </Badge>
      )}
      {card.due && due && (
        <Badge tone={dueTone(card.due, today, card.done)} variant="soft" icon={CalendarDays}>
          {due === 'time' ? card.due.time : dueLabel}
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
      {card.checks.open > 0 && (
        <Badge
          tone={card.checks.next ? dueTone(card.checks.next, today, false) : 'info'}
          variant="soft"
          icon={CircleDot}
          iconLabel={t('tracker.card.checks', { count: card.checks.open })}>
          {card.checks.next ? `${card.checks.open} · ${checkLabel}` : card.checks.open}
        </Badge>
      )}
      {card.comments > 0 && (
        <Badge
          variant="soft"
          icon={MessageCircle}
          iconLabel={t('tracker.card.comments', { count: card.comments })}>
          {card.comments}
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
