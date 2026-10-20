import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { isRunFinished } from '@shared/claude-scenario-runs'

import { Button } from '@amazing-ide/ui/Button'
import { Tooltip } from '@amazing-ide/ui/Tooltip'

import styles from '../ScenarioRunView.module.scss'
import type { RunHeaderProps } from '../ScenarioRunView.types'
import { startedLabel } from '../../scenarios-moments.utils'
import { isResumable } from '../../scenarios-runs.utils'
import { useScenarioActions } from '../../scenarios.queries'
import { StopDialog } from './StopDialog'

/**
 * Шапка прогона: имя (с меткой, когда прогонов сценария несколько), когда начат, и кнопки -
 * разговор головы чатом, пауза или продолжение, стоп с вопросом. Законченный, но подхватываемый
 * прогон вместо паузы и стопа предлагает «Continue the run».
 */
export const RunHeader = ({ project, run, mark }: RunHeaderProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const [isStopping, setIsStopping] = useState(false)
  const isOver = isRunFinished(run.state)
  const subject = [run.scenarioName, mark].filter(Boolean).join(' · ')

  const handleChat = () => void actions.openChat(run.id)

  const handlePause = () => actions.control(run.id, 'pause')

  const handleResume = () => actions.control(run.id, 'resume')

  const handleAskStop = () => setIsStopping(true)

  const handleCloseStop = () => setIsStopping(false)

  const handleStop = () => {
    setIsStopping(false)
    actions.control(run.id, 'stop')
  }

  const handleCarryOn = () => void actions.carryOn(run.id)

  return (
    <div className={styles.head}>
      <div className={styles.titles}>
        <div className={styles.nameLine}>
          <span className={styles.name}>{run.scenarioName}</span>
          {mark && <span className={styles.mark}>{mark}</span>}
        </div>
        <span className={styles.started}>
          {t('claudeCode.scenarios.run.startedAt', { when: startedLabel(run.startedAt) })}
        </span>
      </div>
      <div className={styles.headActions}>
        {/* У головы нет своей строки в ленте, а «почему она так решила» - главный утренний вопрос. */}
        {run.headConversationId && (
          <Tooltip label={t('claudeCode.scenarios.run.mainThreadHint')}>
            <Button size="sm" onClick={handleChat}>
              {t('claudeCode.scenarios.run.mainThread')}
            </Button>
          </Tooltip>
        )}
        {!isOver &&
          (run.state === 'paused' ? (
            <Button size="sm" variant="primary" onClick={handleResume}>
              {t('claudeCode.scenarios.run.resume')}
            </Button>
          ) : (
            <Button size="sm" onClick={handlePause}>
              {t('claudeCode.scenarios.run.pause')}
            </Button>
          ))}
        {!isOver && (
          <Button size="sm" onClick={handleAskStop}>
            {t('claudeCode.scenarios.run.stop')}
          </Button>
        )}
        {isOver && isResumable(run) && (
          <Tooltip label={t('claudeCode.scenarios.run.carryOnHint')}>
            <Button size="sm" variant="primary" onClick={handleCarryOn}>
              {t('claudeCode.scenarios.run.carryOn')}
            </Button>
          </Tooltip>
        )}
      </div>
      {isStopping && <StopDialog subject={subject} onStop={handleStop} onClose={handleCloseStop} />}
    </div>
  )
}
