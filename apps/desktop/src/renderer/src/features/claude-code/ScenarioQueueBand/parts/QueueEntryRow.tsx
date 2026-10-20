import clsx from 'clsx'
import { X, ArrowUp, ArrowDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import { useQueueWhyWords } from '../ScenarioQueueBand.hooks'
import styles from '../ScenarioQueueBand.module.scss'
import type { QueueEntryRowProps } from '../ScenarioQueueBand.types'
import { ScenarioFormsAnswers } from '../../ScenarioFormsAnswers/ScenarioFormsAnswers'

/**
 * Запись очереди: место в жёлобе (порядок читается числом, без счёта строк), имя с меткой, чего
 * она ждёт, ответы - и три дела над записью: сдвинуть, поменять, чего ждать, снять. «Чего ждать» -
 * кнопка, а не слово: очередь - то место, где видна вся ночь и понятно, что третьей не нужно
 * ждать вторую. Запись, которая не завелась, держит место и носит причину.
 */
export const QueueEntryRow = ({
  entry,
  place,
  mark,
  isFirst,
  isLast,
  onMode,
  onMove,
  onRemove,
}: QueueEntryRowProps) => {
  const { t } = useTranslation()
  const whyWords = useQueueWhyWords()

  const handleMode = () => onMode(entry)

  const handleUp = () => onMove(entry, -1)

  const handleDown = () => onMove(entry, 1)

  const handleRemove = () => onRemove(entry)

  return (
    <li className={styles.entry}>
      {/* Порядок скринридеру говорит сам список; число - для глаза. */}
      <span className={styles.place} aria-hidden>
        {place}
      </span>
      <span className={styles.entryText}>
        <span className={styles.entryName}>
          <span className={styles.name}>{entry.scenarioName}</span>
          {mark && <span className={styles.mark}>{mark}</span>}
        </span>
        <span className={styles.facts}>
          <Tooltip
            label={
              entry.afterSuccess
                ? t('claudeCode.scenarios.queue.toAny')
                : t('claudeCode.scenarios.queue.toSuccess')
            }>
            <button
              type="button"
              className={clsx(styles.waits, !entry.afterSuccess && styles.waitsAny)}
              onClick={handleMode}>
              {entry.afterSuccess
                ? t('claudeCode.scenarios.queue.afterSuccess')
                : t('claudeCode.scenarios.queue.afterAny')}
            </button>
          </Tooltip>
          {entry.failure && (
            <span className={styles.failure}>
              {t('claudeCode.scenarios.queue.wouldNotStart', { why: whyWords(entry.failure) })}
            </span>
          )}
          <ScenarioFormsAnswers inputs={entry.inputs} />
        </span>
      </span>
      <span className={styles.entryActions}>
        <IconButton
          icon={ArrowUp}
          size="sm"
          label={t('claudeCode.scenarios.queue.moveUp')}
          disabled={isFirst}
          onClick={handleUp}
        />
        <IconButton
          icon={ArrowDown}
          size="sm"
          label={t('claudeCode.scenarios.queue.moveDown')}
          disabled={isLast}
          onClick={handleDown}
        />
        <IconButton
          icon={X}
          size="sm"
          label={t('claudeCode.scenarios.queue.remove')}
          onClick={handleRemove}
        />
      </span>
    </li>
  )
}
