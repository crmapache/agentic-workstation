import { useTranslation } from 'react-i18next'

import type { QueueWorkdir, ScenarioQueue } from '@shared/scenario-queues'

import { formatCost, formatTokens } from '../scenarios-format.utils'
import type { QueueStatus } from '../scenarios-queues.utils'
import { useScenariosStore } from '../scenarios.store'
import type { ScenarioReading } from '../ScenarioReadings/ScenarioReadings.types'
import { waitClock } from '../../../lib/dates.utils'
import { useProviders } from '../../../state/providers.queries'
import { WORD_LIST } from './QueueCard.constants'

/**
 * Провайдеры сценариев очереди словами: «Claude Code». Имя - от главного процесса, как в окне
 * запуска. Пометки (карточки без сценария) ничего не исполняют и в счёт не идут.
 */
export const useProviderLabel = (queue: ScenarioQueue): string => {
  const { data } = useProviders()
  const ids = [
    ...new Set(queue.items.filter((item) => !item.placeholder).map((item) => item.provider)),
  ]

  return WORD_LIST.format(ids.map((id) => data?.find((one) => one.id === id)?.label ?? id))
}

/** Состояние очереди словом - одно для полосы, плотной карточки и выбора очереди в окне запуска. */
export const useStatusWord = () => {
  const { t } = useTranslation()

  return (status: QueueStatus): string =>
    status.kind === 'held'
      ? t(`scenarios.queues.status.held.${status.reason}`)
      : t(`scenarios.queues.status.${status.kind}`)
}

/** Где очередь работает словом: папка проекта, worktree с его веткой или удалённый worktree. */
export const useWorkdirWord = () => {
  const { t } = useTranslation()

  return (workdir: QueueWorkdir): string => {
    if (workdir.kind === 'project') return t('scenarios.queues.workdir.project')

    return workdir.removed
      ? t('scenarios.queues.workdir.removed')
      : t('scenarios.queues.workdir.worktree', { branch: workdir.gitBranch })
  }
}

/** Прогон элемента очереди - окном по центру; ищется по очереди: она может быть чужого проекта. */
export const useOpenRun = (queueId: string) => {
  const open = useScenariosStore((state) => state.open)

  return (runId: string) => open({ kind: 'run', place: { queueId }, runId })
}

/**
 * Показания строкой значений - одни у строки и у итога в шапке (ADR 0231): время работы, токены
 * со словом «tokens» (без него число не отличить) и деньги - последние два, как только больше нуля.
 */
export const useReadingsLine = () => {
  const { t } = useTranslation()

  return (worked: number, tokens: number, cost: number): ScenarioReading[] => [
    { key: 'worked', label: t('scenarios.queues.readings.worked'), value: waitClock(worked) },
    ...(tokens > 0
      ? [
          {
            key: 'tokens',
            label: t('scenarios.queues.readings.tokens'),
            value: formatTokens(tokens),
            unit: t('scenarios.queues.readings.tokensUnit'),
          },
        ]
      : []),
    ...(cost > 0
      ? [{ key: 'cost', label: t('scenarios.queues.readings.cost'), value: formatCost(cost) }]
      : []),
  ]
}
