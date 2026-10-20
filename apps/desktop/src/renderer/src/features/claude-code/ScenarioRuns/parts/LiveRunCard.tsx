import type { MouseEvent } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { Button } from '@amazing-ide/ui/Button'
import { ProgressBar } from '@amazing-ide/ui/ProgressBar'

import { OWN_PRESS } from '../ScenarioRuns.constants'
import styles from '../ScenarioRuns.module.scss'
import type { LiveRunCardProps } from '../ScenarioRuns.types'
import { roadMood } from '../../scenarios-hub.utils'
import { ScenarioRoadmap } from '../../ScenarioRoadmap/ScenarioRoadmap'
import { RunLimitLine } from './RunLimitLine'
import { RunReadings } from './RunReadings'

/**
 * Идущий прогон (LiveRun в ACC): имя этапа, дорога карточек, показания и - если он встал - его
 * вопрос. Карточка целиком открывает вкладку прогона, как строка сценария открывает редактор;
 * кнопки остаются своими. Вопрос - под чертой оранжевым: единственное здесь, что ждёт человека.
 */
export const LiveRunCard = ({ run, mark, now, onOpen, onControl, onStop }: LiveRunCardProps) => {
  const { t } = useTranslation()
  const isAsking = run.state === 'blocked'

  const handleOpen = () => onOpen(run.id)
  const handlePress = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest(OWN_PRESS)) return

    handleOpen()
  }

  return (
    <div
      className={clsx(styles.card, isAsking && styles.cardAsks)}
      role="presentation"
      onClick={handlePress}>
      <div className={styles.cardHead}>
        <button type="button" className={styles.cardTitles} onClick={handleOpen}>
          <span className={styles.cardName}>{run.scenarioName}</span>
          {mark && <span className={styles.mark}>{mark}</span>}
        </button>
        <span className={styles.cardButtons}>
          {isAsking ? (
            <Button variant="primary" size="sm" onClick={handleOpen}>
              {t('claudeCode.scenarios.hub.answer')}
            </Button>
          ) : run.state === 'paused' ? (
            <Button variant="primary" size="sm" onClick={() => onControl(run.id, 'resume')}>
              {t('claudeCode.scenarios.runs.resume')}
            </Button>
          ) : (
            <Button size="sm" onClick={() => onControl(run.id, 'pause')}>
              {t('claudeCode.scenarios.runs.pause')}
            </Button>
          )}
          <Button size="sm" onClick={() => onStop(run)}>
            {t('claudeCode.scenarios.runs.stop')}
          </Button>
        </span>
      </div>
      {/* Строка этапа есть с первого кадра: появившись позже, она сдвигала бы карточку. */}
      <div className={styles.stage}>{run.stageTitle || run.at}</div>
      <div className={styles.road}>
        {run.roadmap.length > 0 ? (
          <ScenarioRoadmap stops={run.roadmap} mood={roadMood(run.state)} />
        ) : (
          <div className={styles.progress}>
            <ProgressBar
              value={run.total > 0 ? run.done / run.total : 0}
              label={t('claudeCode.scenarios.runs.progress')}
            />
            <span className={styles.readingValue}>
              {t('claudeCode.scenarios.runs.cards', { done: run.done, total: run.total })}
            </span>
          </div>
        )}
      </div>
      <RunReadings run={run} now={now} />
      {run.asking && (
        <button type="button" className={styles.ask} onClick={handleOpen}>
          <span className={styles.askLabel}>{t('claudeCode.scenarios.runs.asking')}</span>
          <span className={styles.askText}>{run.asking}</span>
        </button>
      )}
      {run.limit && <RunLimitLine limit={run.limit} />}
    </div>
  )
}
