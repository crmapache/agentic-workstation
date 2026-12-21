import { useTranslation } from 'react-i18next'

import { useQueryClient } from '@tanstack/react-query'

import { useLogFeed } from '../LogFeed/LogFeed.hooks'
import { HEAD_LOG } from '../RunScreen/RunScreen.constants'
import type { RouteOf } from '../../../lib/route.types'
import { queryKeys } from '../../../state/query-keys'
import { useRun, useWatch } from '../../../state/remote.queries'
import { useStepLog } from '../../../state/scenario.queries'

/** Журнал шага: страницы у IDE и заголовок шага; лента и место прокрутки - useLogFeed. */
export const useStepLogScreen = (route: RouteOf<'stepLog'>) => {
  const { t } = useTranslation()
  const { agentId, projectKey, runId, stepKey } = route
  const queryClient = useQueryClient()
  const log = useStepLog(agentId, projectKey, runId, stepKey)
  const run = useRun(agentId, runId).data
  const feed = useLogFeed(log, stepKey)
  const step = run?.steps.find((one) => one.key === stepKey)

  useWatch(agentId, { kind: 'run', runId })

  const handleRefresh = () => {
    feed.resetPlace()
    void queryClient.resetQueries({
      queryKey: queryKeys.stepLog(agentId, projectKey, runId, stepKey),
    })
  }

  const title =
    stepKey === HEAD_LOG
      ? t('run.headLog')
      : step
        ? step.pass > 1
          ? t('run.pass', { title: step.title, pass: step.pass })
          : step.title
        : t('stepLog.title')

  return { log, feed, title, scenarioName: run?.scenarioName, handleRefresh }
}
