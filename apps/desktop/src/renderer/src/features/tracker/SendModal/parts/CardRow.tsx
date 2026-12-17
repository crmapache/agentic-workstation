import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-link'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'

import styles from '../SendModal.module.scss'
import type { CardRowProps } from '../SendModal.types'
import { useScenarioName } from '../../tracker.hooks'
import { CardNumber } from '../../CardNumber/CardNumber'

/**
 * Строка карточки в списке отправки: место в очереди, номер с заголовком (ADR 0229) и её сценарий.
 * Карточка без сценария - бледная, с «Skipped»: в очереди она встанет пометкой, и очередь пройдёт
 * мимо. Ждущая (ADR 0230) - бледная без места, справа - кого она ждёт.
 */
export const CardRow = ({ card, index }: CardRowProps) => {
  const { t } = useTranslation()
  const name = useScenarioName(card.scenario)
  const waits = card.blockers
    .filter((one) => !one.done)
    .map((one) => numberedTitle(one))
    .join(', ')
  const note =
    index === null
      ? t('tracker.send.waits', { cards: waits })
      : card.scenario
        ? name
        : t('tracker.send.passed')

  return (
    <li
      className={clsx(styles.item, (!card.scenario || index === null) && styles.placeholder)}
      data-case={letterCase(numberedTitle(card))}>
      <span className={styles.index}>{index === null ? '' : index + 1}</span>
      <span className={styles.cardTitle}>
        <CardNumber number={card.number} size="xs" />
        {card.title}
      </span>
      <span className={styles.scenarioName}>{note}</span>
    </li>
  )
}
