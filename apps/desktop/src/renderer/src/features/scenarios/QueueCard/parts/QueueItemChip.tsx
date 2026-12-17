import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { OctagonPause } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { isAreaPress } from '@agentic-workstation/ui/Card.utils'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { MARK_ICON_SIZE, NAME_ON_ROW_LINE } from '../QueueCard.constants'
import { useOpenRun } from '../QueueCard.hooks'
import styles from '../QueueCard.module.scss'
import type { QueueItemChipProps } from '../QueueCard.types'
import { itemStopOf } from '../QueueCard.utils'
import { answerChips } from '../../scenarios-answers.utils'
import { ScenarioAlert } from '../../ScenarioAlert/ScenarioAlert'
import { ScenarioFormsAnswers } from '../../ScenarioFormsAnswers/ScenarioFormsAnswers'
import { ScenarioStop } from '../../ScenarioStop/ScenarioStop'
import { QueueFocus } from './QueueFocus'
import { QueueItemEnd } from './QueueItemEnd'
import { QueueItemState } from './QueueItemState'
import { RunReadings } from './RunReadings'

/**
 * Один сценарий очереди - остановка на её дороге (ADR 0231): кружок на рельсе, имя, состояние,
 * метка «встанет после него» и цифры прогона - колонками, общими на весь список; под ними
 * ответы. У ждущей у края - меню. С прогоном строка нажимается вся и открывает его (клавиатуре -
 * кнопка имени). Строка, на которой очередь стоит (идёт, встала, пойдёт с неё дальше или ждёт
 * «Mark done»), раскрыта разделом QueueFocus с её кнопками внизу справа. Отказ старта - под
 * именем, если его не сказала остановка. Пометка - карточка трекера без сценария - бледная: очередь
 * пройдёт мимо неё.
 */
export const QueueItemChip = ({ queue, item, number, run, isPassed, goOn }: QueueItemChipProps) => {
  const { t } = useTranslation()
  const openRun = useOpenRun(queue.id)
  const isRunning = item.state === 'running'
  const isFocus = isRunning || goOn !== null || item.state === 'failed' || item.state === 'stopped'
  const stop = itemStopOf(item, run, isFocus)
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
  const hasMeta = condition !== '' || answerChips(item.inputs).length > 0
  // Имя идёт на базовой линии строки (метка и цифры - всегда заглавные): своего data-case у него
  // нет, а замер мерил бы строчное по его строчным.
  const nameIgnore = letterCase(item.scenarioName) === 'lower' ? NAME_ON_ROW_LINE : undefined

  const handleOpen = () => openRun(item.runId)

  const handleAreaClick = (event: MouseEvent<HTMLLIElement>) => {
    if (isAreaPress(event)) handleOpen()
  }

  return (
    <li
      className={clsx(
        styles.item,
        isPassed && styles.itemPassed,
        item.runId && styles.itemPressable,
        item.placeholder && styles.itemPlaceholder,
      )}
      onClick={item.runId ? handleAreaClick : undefined}>
      {/* Порядок скринридеру говорит сам список; кружок с номером - для глаза. */}
      <span className={styles.itemStop} aria-hidden>
        {/* Без кольца: у идущей уже крутится остановка дороги карточек в её разделе. */}
        <ScenarioStop look={stop.look} number={number} here={stop.here} still />
      </span>
      {item.runId ? (
        <Tooltip label={t('scenarios.queues.items.open')}>
          <button
            type="button"
            className={styles.itemOpen}
            data-align-ignore={nameIgnore}
            onClick={handleOpen}>
            {item.scenarioName}
          </button>
        </Tooltip>
      ) : (
        <span className={styles.itemName} data-align-ignore={nameIgnore}>
          {item.scenarioName}
        </span>
      )}
      <span className={styles.itemState}>
        <QueueItemState item={item} run={run} />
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
      </span>
      <span className={styles.itemReadings}>{run && <RunReadings run={run} />}</span>
      <QueueItemEnd queue={queue} item={item} />
      {(refusal || hasMeta) && (
        <div className={styles.itemBelow}>
          {refusal && <ScenarioAlert tone="danger">{refusal}</ScenarioAlert>}
          {hasMeta && (
            <div className={styles.itemMeta}>
              {condition && <span className={styles.condition}>{condition}</span>}
              <ScenarioFormsAnswers inputs={item.inputs} />
            </div>
          )}
        </div>
      )}
      {isFocus && <QueueFocus queue={queue} item={item} run={run} goOn={goOn} />}
    </li>
  )
}
