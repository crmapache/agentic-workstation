import { useTranslation } from 'react-i18next'

import type { ClockFormatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import type { TaskWire } from '@agentic-workstation/remote-protocol/task-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { Notice } from '@agentic-workstation/ui/Notice'

import type { JobsScreenState } from '../JobsScreen.hooks'
import styles from '../JobsScreen.module.scss'
import { scheduleText } from '../../jobs.utils'
import { momentText } from '../../../../lib/time.utils'

/**
 * Задание карточкой: имя, ритм словами и ближайший срок, что велено сделать, метки (выключено,
 * поручение, срок пропущен, идёт проверка, ждут запуска) и кнопки - запустить, остановить идущий
 * прогон, включить и выключить, пропустить ближайший срок или вернуть его.
 */
export const JobCard = ({
  task,
  clock,
  screen,
}: {
  task: TaskWire
  clock: ClockFormatWire
  screen: JobsScreenState
}) => {
  const { t } = useTranslation()
  const running = screen.openRunOf(task)
  const next = task.nextAt > 0 ? momentText(task.nextAt - screen.offset, screen.now) : ''
  const facts = [
    task.kind === 'schedule' && scheduleText(t, task.schedule, clock),
    next && t('jobs.next', { at: next }),
  ]

  return (
    <Card
      title={task.name}
      description={facts.filter(Boolean).join(' · ') || undefined}
      actions={
        task.kind === 'goal' ? (
          <Badge variant="soft">{t('jobs.goal')}</Badge>
        ) : !task.enabled ? (
          <Badge variant="soft">{t('jobs.off')}</Badge>
        ) : undefined
      }>
      <div className={styles.body}>
        <p className={styles.prompt}>{task.prompt}</p>
        {(task.skipped || task.checking || task.queued > 0) && (
          <div className={styles.marks}>
            {task.skipped && <Badge variant="soft">{t('jobs.skippedNext')}</Badge>}
            {task.checking && <Badge variant="status">{t('jobs.checking')}</Badge>}
            {task.queued > 0 && (
              <Badge variant="soft">{t('jobs.queued', { count: task.queued })}</Badge>
            )}
          </div>
        )}
        {task.checkFailure && (
          <Notice tone="danger">{t('jobs.checkFailed', { detail: task.checkFailure })}</Notice>
        )}
        <div className={styles.actions}>
          <Button
            size="touch"
            variant="primary"
            disabled={screen.busy}
            onClick={() => screen.handleRunNow(task)}>
            {t('jobs.actions.runNow')}
          </Button>
          {running && (
            <Button
              size="touch"
              variant="danger"
              disabled={screen.busy}
              onClick={() => screen.handleStop(running)}>
              {t('jobs.actions.stop')}
            </Button>
          )}
          {task.kind === 'schedule' && (
            <Button
              size="touch"
              variant="secondary"
              disabled={screen.busy}
              onClick={() => screen.handleEnabled(task)}>
              {t(task.enabled ? 'jobs.actions.turnOff' : 'jobs.actions.turnOn')}
            </Button>
          )}
          {task.skippable && (
            <Button
              size="touch"
              variant="secondary"
              disabled={screen.busy}
              onClick={() => screen.handleSkip(task)}>
              {t(task.skipped ? 'jobs.actions.unskipNext' : 'jobs.actions.skipNext')}
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}
