import {
  Flag,
  Lock,
  Workflow,
  AlarmClock,
  CirclePlay,
  CircleCheck,
  CalendarDays,
  AlarmClockOff,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { waitsProgress } from '@shared/tracker-waits'

import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../CardModal.module.scss'
import type { CardFactsProps } from '../CardModal.types'
import { statusOf } from '../CardModal.utils'
import { useDueLabel, useRunBadge, useRepeatLabel, useScenarioName } from '../../tracker.hooks'
import { dueTone, dueDayOf, priorityTone } from '../../tracker.utils'
import { CardRefList } from '../../CardRefList/CardRefList'
import { ObstacleList } from '../../ObstacleList/ObstacleList'
import { fullDayLabel, weekdayDayLabel } from '../../../../lib/dates.utils'

/**
 * Свойства карточки на чтение - колонкой справа, подпись над значением: статус и приоритет
 * всегда, чего она ждёт (ADR 0230, 0274) и кто ждёт её, срок, повтор и сценарий - если есть. Метки те же, что на плитке (сценарий - имя и
 * отдельно состояние прогона), а ближний срок ещё и полной датой: на плитке «Fri» понятно рядом
 * с соседями, в окне - нет.
 */
export const CardFacts = ({ card, today }: CardFactsProps) => {
  const { t } = useTranslation()
  const dueLabel = useDueLabel(card.due, today)
  const repeatLabel = useRepeatLabel()
  const scenarioName = useScenarioName(card.scenario)
  const run = useRunBadge(card.run)
  const status = statusOf(card)
  const waits = waitsProgress(card)
  const priority = priorityTone(card.priority)
  const dueDay = card.due ? dueDayOf(card.due) : null
  // Ближний срок метка пишет словом («Tomorrow», «Fri») - под ним полная дата; дальний она уже
  // пишет датой, и второй раз её не повторяем.
  const dueNote =
    dueDay !== null && !dueLabel.startsWith(weekdayDayLabel(dueDay)) ? fullDayLabel(dueDay) : null

  return (
    <dl className={styles.facts}>
      <div className={styles.fact}>
        <dt className={styles.factLabel}>{t('tracker.cardModal.status.label')}</dt>
        <dd className={styles.factValue}>
          {card.blocked ? (
            <Badge variant="soft" icon={Lock}>
              {t('tracker.cardModal.status.waiting')}
            </Badge>
          ) : status === 'todo' ? (
            <span className={styles.factText}>{t('tracker.cardModal.status.todo')}</span>
          ) : (
            <Badge
              tone={status === 'done' ? 'success' : 'info'}
              variant="soft"
              icon={status === 'done' ? CircleCheck : CirclePlay}>
              {t(`tracker.cardModal.status.${status}`)}
            </Badge>
          )}
        </dd>
      </div>
      {waits.count > 0 && (
        <div className={styles.fact}>
          <dt className={styles.factLabel}>{t('tracker.cardModal.waitsForDone', waits)}</dt>
          <dd className={styles.factValue}>
            {card.blockers.length > 0 && <CardRefList refs={card.blockers} />}
            {card.obstacles.length > 0 && <ObstacleList card={card} />}
          </dd>
        </div>
      )}
      {card.unblocks.length > 0 && (
        <div className={styles.fact}>
          <dt className={styles.factLabel}>{t('tracker.cardModal.unblocks')}</dt>
          <dd className={styles.factValue}>
            <CardRefList refs={card.unblocks} />
          </dd>
        </div>
      )}
      {card.due && (
        <div className={styles.fact}>
          <dt className={styles.factLabel}>{t('tracker.cardModal.date')}</dt>
          <dd className={styles.factValue}>
            <Badge tone={dueTone(card.due, today, card.done)} variant="soft" icon={CalendarDays}>
              {dueLabel}
            </Badge>
            {dueNote && <span className={styles.factNote}>{dueNote}</span>}
          </dd>
        </div>
      )}
      {card.repeat && (
        <div className={styles.fact}>
          <dt className={styles.factLabel}>{t('tracker.repeat.label')}</dt>
          <dd className={styles.factValue}>
            <span className={styles.factText}>{repeatLabel(card.repeat)}</span>
          </dd>
        </div>
      )}
      <div className={styles.fact}>
        <dt className={styles.factLabel}>{t('tracker.priority.label')}</dt>
        <dd className={styles.factValue}>
          {priority ? (
            <Badge tone={priority} variant="soft" icon={Flag}>
              {t(`tracker.priority.${card.priority}`)}
            </Badge>
          ) : (
            <span className={styles.factText}>{t('tracker.priority.4')}</span>
          )}
        </dd>
      </div>
      {card.scenario && (
        <div className={styles.fact}>
          <dt className={styles.factLabel}>{t('tracker.cardModal.scenario')}</dt>
          <dd className={styles.factValue}>
            <Badge tone="neutral" variant="marker" icon={Workflow}>
              {scenarioName}
            </Badge>
            {run && (
              <Badge tone={run.tone} variant="status">
                {run.label}
              </Badge>
            )}
            {card.autoRun && (
              <Badge tone="neutral" variant="marker" icon={AlarmClock}>
                {t('tracker.autoRun.badge')}
              </Badge>
            )}
            {card.autoRun && card.autoRunFailure && (
              <Badge tone="danger" variant="soft" icon={AlarmClockOff}>
                {t('tracker.autoRun.didNotStart')}
              </Badge>
            )}
          </dd>
        </div>
      )}
    </dl>
  )
}
