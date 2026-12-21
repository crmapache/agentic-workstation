import { Timer } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { Section } from '@agentic-workstation/ui/Section'

import type { RouteOf } from '../../../lib/route.types'
import { ConfirmDialog } from '../../../shell/ConfirmDialog/ConfirmDialog'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { useJobsScreen } from './JobsScreen.hooks'
import styles from './JobsScreen.module.scss'
import { JobCard } from './parts/JobCard'
import { JobRuns } from './parts/JobRuns'

/**
 * Задания по расписанию проекта (ADR 0259): каждое карточкой с ритмом и кнопками, прогоны ниже.
 * Завести задание и поменять его текст, ритм и режим - за столом: это форма, а не кнопка.
 */
export const JobsScreen = ({ route }: { route: RouteOf<'jobs'> }) => {
  const { t } = useTranslation()
  const screen = useJobsScreen(route)
  const { jobs } = screen
  const data = jobs.data

  return (
    <Screen title={t('jobs.title')} subtitle={screen.projectName} agentId={route.agentId}>
      {!data && !jobs.isError && <LinkWait agentId={route.agentId} label={t('jobs.loading')} />}
      {jobs.isError && !data && (
        <LoadFailed error={jobs.error} onRetry={() => void jobs.refetch()} />
      )}
      {data && data.tasks.length === 0 && (
        <EmptyState
          icon={Timer}
          title={t('jobs.empty.title')}
          description={t('jobs.empty.description')}
        />
      )}
      {data && data.tasks.length > 0 && (
        <Section size="sm" title={t('jobs.tasks')} count={data.tasks.length}>
          <div className={styles.cards}>
            {data.tasks.map((task) => (
              <JobCard key={task.id} task={task} clock={data.clock} screen={screen} />
            ))}
          </div>
        </Section>
      )}
      {data && (data.tasks.length > 0 || data.runs.length > 0) && (
        <JobRuns runs={data.runs} cut={data.cut} screen={screen} />
      )}
      <ConfirmDialog
        open={screen.stopping !== null}
        title={screen.stopTitle}
        confirmLabel={t('jobs.actions.stop')}
        onConfirm={screen.confirmStop}
        onClose={screen.closeStop}
      />
    </Screen>
  )
}
