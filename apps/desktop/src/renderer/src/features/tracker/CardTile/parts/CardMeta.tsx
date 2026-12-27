import {
  Flag,
  Link,
  Repeat,
  LockOpen,
  CircleDot,
  CirclePlay,
  CalendarDays,
  AlarmClockOff,
  CalendarClock,
  MessageCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { dueAhead } from '@shared/tracker-subtasks'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../CardTile.module.scss'
import type { CardMetaProps } from '../CardTile.types'
import { useDueLabel, useRepeatLabel } from '../../tracker.hooks'
import { dueTone, dueInDay, priorityTone } from '../../tracker.utils'
import { CardRefButton } from './CardRefButton'

/**
 * Метки карточки мягкими плашками под описанием: «в работе» первым (ADR 0158), «Unblocks» с
 * номерами тех, кто её ждёт (ADR 0230: пока она не сделана, они стоят), день карточки - срок или
 * ближайшая подзадача - со знаком повтора и отдельно общий срок, если он впереди (ADR 0296),
 * приоритет, ссылка из описания хостом, открытые пункты с ближайшим сроком проверки тем же тоном,
 * что срок карточки (ADR 0237: свой срок, срок карточки он не трогает), сколько комментариев (ADR
 * 0236; значок - круглый: у квадратного хвостик тянет рисунок ниже середины метки) и «запуск в срок
 * не ушёл». В дне недельного листа от срока остаётся то, чего шапка дня не
 * говорит (dueInDay). Сценарий с прогоном сюда не
 * входит - он подвалом (CardScenario, ADR 0183).
 */
export const CardMeta = ({ card, today, preview, inDay, isDayShown }: CardMetaProps) => {
  const { t } = useTranslation()
  const { day } = card
  const dayLabel = useDueLabel(day, today)
  // Повтор показать негде, кроме метки дня: у повторяющейся она стоит всегда.
  const shown = isDayShown && !card.repeat ? null : inDay ? dueInDay(card, today) : day && 'whole'
  const ahead = dueAhead(card)
  const aheadLabel = useDueLabel(ahead, today)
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
    !shown &&
    !ahead &&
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
      {day && shown && (
        <Badge tone={dueTone(day, today, card.done)} variant="soft" icon={CalendarDays}>
          {shown === 'time' ? day.time : dayLabel}
          {card.repeat && (
            <Repeat
              className={styles.metaIcon}
              role="img"
              aria-label={t('tracker.repeat.badge', { rule: repeatLabel(card.repeat) })}
            />
          )}
        </Badge>
      )}
      {ahead && (
        <Badge variant="soft" icon={CalendarClock}>
          {t('tracker.card.dueAhead', { when: aheadLabel })}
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
