import { isRunFinished } from '@shared/scenario-runs'

import { Notice } from '@agentic-workstation/ui/Notice'

import styles from '../RunModal.module.scss'
import type { RunPageProps } from '../RunModal.types'
import { askingStep } from '../RunModal.utils'
import { CLOCK_TICK_MS } from '../../scenarios.constants'
import { ScenarioRunTimeline } from '../../ScenarioRunTimeline/ScenarioRunTimeline'
import { useNow } from '../../../../lib/now.hooks'
import { EndBanner } from './EndBanner'
import { LimitStrip } from './LimitStrip'
import { RunFacts } from './RunFacts'
import { RunQuestionCard } from './RunQuestionCard'

/**
 * Таймлайн прогона в теле окна, как стол ACC: строка цифр и дорога, итог законченного, ошибка,
 * лимит, вопрос - то, что читают первым, - и под ними этапы и шаги. Часы тикают, только пока
 * прогон идёт: у законченного всё - разность двух штампов.
 */
export const RunPage = ({ ref, place, run, onOpenLog }: RunPageProps) => {
  const isOver = isRunFinished(run.state)
  const now = useNow(!isOver, CLOCK_TICK_MS)
  const asking = askingStep(run)

  return (
    <div ref={ref} className={styles.page}>
      <RunFacts run={run} now={now} />
      {isOver && <EndBanner run={run} />}
      {!isOver && run.error && (
        <Notice tone="danger" role="alert">
          {run.error}
        </Notice>
      )}
      {!isOver && run.limit && <LimitStrip limit={run.limit} />}
      {!isOver && run.question && (
        <RunQuestionCard
          place={place}
          runId={run.id}
          question={run.question}
          onOpenLog={asking ? () => onOpenLog(asking) : undefined}
        />
      )}
      <ScenarioRunTimeline run={run} now={now} onOpenLog={onOpenLog} />
    </div>
  )
}
