import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import { useQueueWhyWords } from '../ScenarioQueueBand.hooks'
import styles from '../ScenarioQueueBand.module.scss'
import type { QueueHeldProps } from '../ScenarioQueueBand.types'
import { withoutStop } from '../../scenarios-forms.utils'
import { namedRun } from '../../scenarios-queue.utils'

/**
 * Очередь встала - единственное громкое место полосы: остаток ночи стоит, и запустить его может
 * только человек. Текст - кнопка в прогон, на котором встали («какой именно?» - первый вопрос).
 * «Продолжить» говорит, что сделает: рядом идёт прогон - очередь встанет за него, а не поднимет
 * второй набор агентов в той же рабочей копии.
 */
export const QueueHeld = ({ standing, canGoOn, onOpenRun, onGoOn, onClear }: QueueHeldProps) => {
  const { t } = useTranslation()
  const whyWords = useQueueWhyWords()
  const words = t('claudeCode.scenarios.queue.held', {
    name: namedRun(standing.name, standing.mark),
    why: withoutStop(whyWords(standing.why)),
  })
  const goOn = (
    <Button size="sm" variant="primary" onClick={onGoOn}>
      {standing.after
        ? t('claudeCode.scenarios.queue.goOnBehind')
        : t('claudeCode.scenarios.queue.goOn')}
    </Button>
  )

  const handleOpen = () => onOpenRun(standing.runId)

  return (
    <div role="status" className={styles.held}>
      <span className={styles.heldLabel}>{t('claudeCode.scenarios.queue.stopped')}</span>
      {/* Запись, которая не завелась, прогона не оставила - открывать нечего, её строка говорит почему. */}
      {standing.runId ? (
        <Tooltip label={t('claudeCode.scenarios.queue.openRun')} stretch>
          <button type="button" className={styles.heldOpen} onClick={handleOpen}>
            {words}
          </button>
        </Tooltip>
      ) : (
        <span className={styles.heldText}>{words}</span>
      )}
      <span className={styles.heldActions}>
        {canGoOn &&
          (standing.after ? (
            <Tooltip
              label={t('claudeCode.scenarios.queue.goOnBehindHint', {
                name: namedRun(standing.after.scenarioName, standing.afterMark),
              })}>
              {goOn}
            </Tooltip>
          ) : (
            goOn
          ))}
        <Button size="sm" onClick={onClear}>
          {t('claudeCode.scenarios.queue.clear')}
        </Button>
      </span>
    </div>
  )
}
