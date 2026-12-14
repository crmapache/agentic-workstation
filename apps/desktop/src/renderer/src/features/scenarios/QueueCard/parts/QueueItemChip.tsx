import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { OctagonPause } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { isAreaPress } from '@agentic-workstation/ui/Card.utils'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { MARK_ICON_SIZE } from '../QueueCard.constants'
import { useOpenRun } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueItemChipProps } from '../QueueCard.types'
import { answerChips } from '../../scenarios-answers.utils'
import { ScenarioAlert } from '../../ScenarioAlert/ScenarioAlert'
import { ScenarioFormsAnswers } from '../../ScenarioFormsAnswers/ScenarioFormsAnswers'
import { ScenarioStatePill } from '../../ScenarioStatePill/ScenarioStatePill'
import { QueueItemActions } from './QueueItemActions'
import { QueueItemEnd } from './QueueItemEnd'
import { QueueRunning } from './QueueRunning'

/**
 * Один сценарий очереди строкой во всю ширину: слева место, имя, состояние, метка «встанет после
 * него», ответы; справа кнопки (QueueItemActions) и у самого края цифры прогона или меню ждущего
 * (QueueItemEnd). С прогоном строка нажимается вся и открывает его (клавиатуре - кнопка имени).
 * Идущий раскрывается: под шапкой и цифрами, за чертой, - этап, дорога карточек и его кнопки
 * (QueueRunning). Отказ старта - под
 * именем, если его не сказала полоса остановки. Пометка - карточка трекера без сценария - бледная,
 * с «Skipped» сразу: очередь пройдёт мимо неё.
 */
export const QueueItemChip = ({ queue, item, number, run, goOn }: QueueItemChipProps) => {
  const { t } = useTranslation()
  const openRun = useOpenRun(queue.id)
  const isRunning = item.state === 'running'
  const isMarked = queue.stopAfterItemId === item.id
  const isHeldOnIt = queue.hold?.reason === 'refused' && queue.hold.itemId === item.id
  const refusal =
    item.refusal && !isHeldOnIt
      ? t('scenarios.queues.items.refused', {
          why: t(`scenarios.codes.${item.refusal}`, { defaultValue: t('scenarios.codes.unknown') }),
        })
      : ''
  const condition = item.placeholder
    ? t('scenarios.queues.items.placeholder')
    : item.doneByHand
      ? t('scenarios.queues.items.doneByHand')
      : ''
  const hasAnswers = answerChips(item.inputs).length > 0

  const handleOpen = () => openRun(item.runId)

  const handleAreaClick = (event: MouseEvent<HTMLLIElement>) => {
    if (isAreaPress(event)) handleOpen()
  }

  return (
    <li
      className={clsx(
        styles.item,
        isRunning && styles.itemRunning,
        item.runId && styles.itemPressable,
        item.placeholder && styles.itemPlaceholder,
      )}
      onClick={item.runId ? handleAreaClick : undefined}>
      {/* Порядок скринридеру говорит сам список; число - для глаза. Своей колонкой: всё, что под
          шапкой, встаёт ровно под именем. */}
      <span className={styles.itemNumber} aria-hidden>
        {number}
      </span>
      <div className={styles.itemMain}>
        <div className={styles.itemBody}>
          <div className={styles.itemHead}>
            {item.runId ? (
              <Tooltip label={t('scenarios.queues.items.open')}>
                <button
                  type="button"
                  className={styles.itemOpen}
                  data-case={letterCase(item.scenarioName)}
                  onClick={handleOpen}>
                  {item.scenarioName}
                </button>
              </Tooltip>
            ) : (
              <span className={styles.itemName} data-case={letterCase(item.scenarioName)}>
                {item.scenarioName}
              </span>
            )}
            {item.placeholder || item.state === 'skipped' ? (
              <ScenarioStatePill of="step" state="skipped" />
            ) : item.state === 'running' ? (
              <ScenarioStatePill
                of="run"
                state={run?.state ?? 'starting'}
                limited={(run?.limit ?? null) !== null}
              />
            ) : item.state === 'waiting' ? (
              <ScenarioStatePill of="step" state="waiting" />
            ) : (
              <ScenarioStatePill of="run" state={item.state} />
            )}
            {isMarked && (
              <Tooltip label={t('scenarios.queues.items.stopMark')}>
                <OctagonPause
                  className={styles.mark}
                  size={MARK_ICON_SIZE}
                  role="img"
                  aria-label={t('scenarios.queues.items.stopMark')}
                />
              </Tooltip>
            )}
          </div>
          {refusal && <ScenarioAlert tone="danger">{refusal}</ScenarioAlert>}
          {(condition || hasAnswers) && (
            <div className={styles.itemMeta}>
              {condition && <span className={styles.condition}>{condition}</span>}
              <ScenarioFormsAnswers inputs={item.inputs} />
            </div>
          )}
        </div>
        <QueueItemActions queue={queue} item={item} goOn={goOn} />
      </div>
      <QueueItemEnd queue={queue} item={item} run={run} />
      {isRunning && <QueueRunning queue={queue} item={item} live={run} />}
    </li>
  )
}
