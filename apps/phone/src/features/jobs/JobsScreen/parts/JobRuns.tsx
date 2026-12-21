import { useTranslation } from 'react-i18next'

import type { TaskRunSummaryWire } from '@agentic-workstation/remote-protocol/task-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Section } from '@agentic-workstation/ui/Section'

import type { JobsScreenState } from '../JobsScreen.hooks'
import { JOB_RUN_TONES } from '../../jobs.constants'
import { runLine } from '../../jobs.utils'
import { momentText } from '../../../../lib/time.utils'
import { ListGroup } from '../../../../shell/ListGroup/ListGroup'
import { ListRow } from '../../../../shell/ListRow/ListRow'

/** Прогоны заданий проекта, новые первыми: чей, когда, чем кончился; строка ведёт на прогон. */
export const JobRuns = ({
  runs,
  cut,
  screen,
}: {
  runs: readonly TaskRunSummaryWire[]
  cut: boolean
  screen: JobsScreenState
}) => {
  const { t } = useTranslation()

  return (
    <Section size="sm" title={t('jobs.runs')} count={runs.length}>
      {runs.length === 0 && <Notice tone="neutral">{t('jobs.noRuns')}</Notice>}
      {runs.length > 0 && (
        <ListGroup label={t('jobs.runs')}>
          {runs.map((run) => (
            <ListRow
              key={run.id}
              title={run.taskName}
              description={[
                momentText((run.startedAt || run.endedAt) - screen.offset, screen.now),
                runLine(t, run),
              ]
                .filter(Boolean)
                .join(' · ')}
              trailing={
                <Badge variant="status" tone={JOB_RUN_TONES[run.state] ?? 'neutral'}>
                  {t(`jobs.states.${run.state}`, { defaultValue: run.state })}
                </Badge>
              }
              muted={run.state === 'skipped'}
              onClick={() => screen.handleOpenRun(run)}
            />
          ))}
        </ListGroup>
      )}
      {cut && <Notice tone="neutral">{t('jobs.cut')}</Notice>}
    </Section>
  )
}
