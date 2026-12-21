import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  TaskWire,
  TaskRunSummaryWire,
} from '@agentic-workstation/remote-protocol/task-wire-types'

import { isRunOpen } from '../jobs.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useJobs } from '../../../state/jobs.queries'
import { useInventory } from '../../../state/remote.queries'

/** Подписи сроков стареют: сегодняшнее время завтра пишется с датой. */
const TICK_MS = 60_000

/**
 * Задания проекта и их прогоны (ADR 0259): список - командой по номеру перемены заданий, кнопки -
 * командами IDE; после нажатия список перечитается сам с новым номером. Остановка идущего прогона -
 * через «точно?».
 */
export const useJobsScreen = (route: RouteOf<'jobs'>) => {
  const { t } = useTranslation()
  const { agentId, projectKey } = route
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const jobs = useJobs(agentId, projectKey)
  const runNow = useCommand(agentId, 'tasks.runNow')
  const setEnabled = useCommand(agentId, 'tasks.setEnabled')
  const skipNext = useCommand(agentId, 'tasks.skipNext')
  const stop = useCommand(agentId, 'tasks.stop')
  const [stopping, setStopping] = useState<TaskRunSummaryWire | null>(null)
  const runs = jobs.data?.runs ?? []

  return {
    jobs,
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
    projectName: inventory?.projects.find((project) => project.key === projectKey)?.name,
    busy: runNow.isPending || setEnabled.isPending || skipNext.isPending || stop.isPending,
    stopping,
    stopTitle: stopping ? t('jobs.stopConfirm', { name: stopping.taskName }) : '',
    /** Идущий или спящий прогон задания - его кнопка Stop. */
    openRunOf: (task: TaskWire) =>
      runs.find((run) => run.taskId === task.id && isRunOpen(run)) ?? null,
    handleRunNow: (task: TaskWire) => runNow.mutate({ taskId: task.id }),
    handleEnabled: (task: TaskWire) =>
      setEnabled.mutate({ taskId: task.id, enabled: !task.enabled }),
    handleSkip: (task: TaskWire) => skipNext.mutate({ taskId: task.id, skip: !task.skipped }),
    handleStop: setStopping,
    confirmStop: () => stopping && stop.mutate({ runId: stopping.id }),
    closeStop: () => setStopping(null),
    handleOpenRun: (run: TaskRunSummaryWire) =>
      navigate({ name: 'jobRun', agentId, projectKey, runId: run.id }),
  }
}

export type JobsScreenState = ReturnType<typeof useJobsScreen>
