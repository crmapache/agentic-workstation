import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useQueryClient } from '@tanstack/react-query'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { RouteOf } from '../../../lib/route.types'
import { useJobLog, useJobRun } from '../../../state/jobs.queries'
import { queryKeys } from '../../../state/query-keys'
import { LogFeed } from '../../run/LogFeed/LogFeed'
import { useLogFeed } from '../../run/LogFeed/LogFeed.hooks'
import { Screen } from '../../../shell/Screen/Screen'

/**
 * Журнал прогона задания - его разговор той же лентой, что журнал шага сценария, только для
 * чтения. Живьём он не обновляется - «обновить» в шапке.
 */
export const JobLogScreen = ({ route }: { route: RouteOf<'jobLog'> }) => {
  const { t } = useTranslation()
  const { agentId, runId } = route
  const queryClient = useQueryClient()
  const log = useJobLog(agentId, runId)
  const feed = useLogFeed(log, runId)
  const run = useJobRun(agentId, runId).data

  const handleRefresh = () => {
    feed.resetPlace()
    void queryClient.resetQueries({ queryKey: queryKeys.jobLog(agentId, runId) })
  }

  return (
    <Screen
      title={t('jobs.run.logTitle')}
      subtitle={run?.taskName}
      agentId={agentId}
      actions={
        <IconButton
          icon={RefreshCw}
          size="touch"
          label={t('stepLog.refresh')}
          disabled={log.isFetching}
          onClick={handleRefresh}
        />
      }
      bodyRef={feed.bodyRef}>
      <LogFeed
        agentId={agentId}
        log={log}
        feed={feed}
        loadingLabel={t('jobs.run.logLoading')}
        emptyLabel={t('jobs.run.logNone')}
      />
    </Screen>
  )
}
