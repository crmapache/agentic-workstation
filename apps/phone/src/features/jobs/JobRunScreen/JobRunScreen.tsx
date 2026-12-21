import { SearchX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { JOB_RUN_TONES } from '../jobs.constants'
import type { RouteOf } from '../../../lib/route.types'
import { costText, momentText } from '../../../lib/time.utils'
import { CommandError } from '../../../state/command-error'
import { ConfirmDialog } from '../../../shell/ConfirmDialog/ConfirmDialog'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { StatusLine } from '../../../shell/StatusLine/StatusLine'
import { useJobRunScreen } from './JobRunScreen.hooks'
import { RunFacts } from './parts/RunFacts'
import { RunFooter } from './parts/RunFooter'

/**
 * Прогон задания по расписанию или поручения (ADR 0259): состояние, вопросы к человеку, сон,
 * сбой и отчёт; кнопки и «сказать заданию» - внизу под пальцем.
 */
export const JobRunScreen = ({ route }: { route: RouteOf<'jobRun'> }) => {
  const { t } = useTranslation()
  const screen = useJobRunScreen(route)
  const { run } = screen
  const data = run.data

  if (!data) {
    return (
      <Screen title={t('jobs.run.title')} agentId={route.agentId}>
        {run.isError ? (
          run.error instanceof CommandError && run.error.code === 'notFound' ? (
            <EmptyState icon={SearchX} title={t('jobs.run.gone')} />
          ) : (
            <LoadFailed error={run.error} onRetry={() => void run.refetch()} />
          )
        ) : (
          <LinkWait agentId={route.agentId} label={t('jobs.run.loading')} />
        )}
      </Screen>
    )
  }

  return (
    <Screen
      title={data.taskName}
      subtitle={
        <StatusLine
          badge={
            <Badge tone={JOB_RUN_TONES[data.state] ?? 'neutral'}>
              {t(`jobs.states.${data.state}`, { defaultValue: data.state })}
            </Badge>
          }
          text={[
            data.startedAt > 0 && momentText(data.startedAt - screen.offset, screen.now),
            data.costUsd > 0 && costText(data.costUsd),
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      }
      agentId={route.agentId}
      footer={<RunFooter run={data} screen={screen} />}>
      <RunFacts run={data} screen={screen} />
      <ConfirmDialog
        open={screen.isStopping}
        title={t('jobs.stopConfirm', { name: data.taskName })}
        confirmLabel={t('jobs.actions.stop')}
        onConfirm={screen.handleStop}
        onClose={screen.closeStop}
      />
    </Screen>
  )
}
