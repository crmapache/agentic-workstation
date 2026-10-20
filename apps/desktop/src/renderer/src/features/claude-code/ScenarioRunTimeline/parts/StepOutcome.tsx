import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { isStepOver } from '@shared/claude-scenario-runs'

import styles from '../ScenarioRunTimeline.module.scss'
import type { StepOutcomeProps } from '../ScenarioRunTimeline.types'
import { Glance } from './Glance'

/**
 * Что вышло из шага, под его строкой: вердикт головы (сделано - зелёным, не сделано - красным,
 * отложен до конца списка - жёлтым) с её причиной - markdown, как всё, что она пишет; возвраты
 * на доработку; работу забрала голова; ошибка движка - нашими словами, как есть.
 */
export const StepOutcome = ({ step }: StepOutcomeProps) => {
  const { t } = useTranslation()
  const isUndone = step.verdict === 'undone'
  // У «не сделано» движок кладёт ту же причину и в ошибку - дважды её не пишем.
  const error = step.error && step.error !== step.verdictReason ? step.error : ''

  return (
    <>
      {step.verdict === 'done' && (
        <div className={clsx(styles.verdict, styles.verdictDone)}>
          {t('claudeCode.scenarios.run.step.meetsDone')}
        </div>
      )}
      {step.verdict === 'later' && (
        <div className={clsx(styles.verdict, styles.verdictLater)}>
          {t('claudeCode.scenarios.run.step.later')}
        </div>
      )}
      {step.verdictReason && (
        <div className={clsx(styles.reason, isUndone && styles.verdictUndone)}>
          <Glance text={step.verdictReason} />
        </div>
      )}
      {step.nudges.map((nudge, index) => (
        <div key={index} className={styles.nudge}>
          {t('claudeCode.scenarios.run.step.sentBack', { reason: nudge })}
        </div>
      ))}
      {step.takeOver && (
        <div className={styles.nudge}>
          {t('claudeCode.scenarios.run.step.takenOver', { reason: step.takeOver })}
          {!isStepOver(step.state) && (
            <span className={styles.finishing}>{t('claudeCode.scenarios.run.step.finishing')}</span>
          )}
        </div>
      )}
      {error && <div className={styles.stepError}>{error}</div>}
    </>
  )
}
