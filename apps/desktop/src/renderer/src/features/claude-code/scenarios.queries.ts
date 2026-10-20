import { useMemo } from 'react'

import type { ClaudeState, ImageAttachment } from '@shared/claude'
import type { RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type {
  StepLogPage,
  ScenarioRunControl,
  ScenarioHourRequest,
  ScenarioQueueAction,
} from '@shared/claude-scenario-view'
import type { Scenario, ScenarioScope, ScenarioOutcome } from '@shared/claude-scenarios'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { useScenariosStore } from './scenarios.store'
import type { ProjectRef } from './scenarios.types'

/** Хаб проекта: полки, прошлые прогоны, часы и очередь. Дальше его приносит событие. */
export const useScenariosView = (project: ProjectRef, enabled = true) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeScenarios(project.rootPath),
    queryFn: () => invoke('claudeScenarios:list', { projectId: project.id }),
    staleTime: Infinity,
    enabled,
  })

/** Идущие прогоны сводками - единственная правда о том, что идёт; дальше раз в секунду событием. */
export const useScenarioLive = (project: ProjectRef, enabled = true) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeScenarioLive(project.rootPath),
    queryFn: async () => (await invoke('claudeScenarios:live', { projectId: project.id })).runs,
    staleTime: Infinity,
    enabled,
  })

/** Запись прогона целиком - только у открытой вкладки: она весит десятки килобайт. */
export const useScenarioRun = (project: ProjectRef, runId: string) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeScenarioRun(runId),
    queryFn: () => invoke('claudeScenarios:run', { projectId: project.id, runId }),
    staleTime: Infinity,
    enabled: runId.length > 0,
  })

/** Лог шага: первая страница - концом вперёд; выше - через loadEarlier. */
export const useStepLog = (
  project: ProjectRef,
  runId: string,
  key: string,
  conversationId: string,
) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeStepLog(runId, key),
    queryFn: () =>
      invoke('claudeScenarios:log', {
        projectId: project.id,
        runId,
        key,
        conversationId,
        earlier: false,
      }),
    staleTime: 0,
  })

/**
 * События сценариев - в кэш: хаб и идущие прогоны всегда, запись прогона - только если её
 * вкладка её спрашивала (запись, которую окно не держит, событие не заводит).
 */
export const useScenariosSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('claudeScenarios:view', ({ projectPath, view }) =>
    queryClient.setQueryData(QUERY_KEYS.claudeScenarios(projectPath), view),
  )
  useIpcEvent('claudeScenarios:live', ({ projectPath, runs }) =>
    queryClient.setQueryData<RunSummary[]>(QUERY_KEYS.claudeScenarioLive(projectPath), runs),
  )
  useIpcEvent('claudeScenarios:run', ({ run }) => {
    const key = QUERY_KEYS.claudeScenarioRun(run.id)

    if (queryClient.getQueryData(key) !== undefined)
      queryClient.setQueryData<ScenarioRun | null>(key, run)
  })
}

/**
 * Действия сценариев проекта. Отказ главного процесса - кодом в стор (плашка над хабом), ответ
 * с новым состоянием - в кэш. Хаб главный процесс рассылает сам после каждой перемены.
 */
export const useScenarioActions = (project: ProjectRef) => {
  const queryClient = useQueryClient()
  const updateHub = useScenariosStore((store) => store.updateHub)

  return useMemo(() => {
    const projectId = project.id
    const said = async (request: Promise<ScenarioOutcome>): Promise<boolean> => {
      try {
        const outcome = await request

        if (!outcome.ok) updateHub(project.rootPath, () => ({ outcome: outcome.code }))

        return outcome.ok
      } catch (error) {
        console.warn('[scenarios] просьба не выполнилась:', error)

        return false
      }
    }
    const state = (request: Promise<ClaudeState>) =>
      request
        .then((next) => queryClient.setQueryData(QUERY_KEYS.claudeState, next))
        .catch((error: unknown) => console.warn('[scenarios] вкладка не открылась:', error))

    return {
      save: async (scenario: Scenario, scope: ScenarioScope) => {
        const saved = await invoke('claudeScenarios:save', { projectId, scenario, scope })

        if (!saved.ok) updateHub(project.rootPath, () => ({ outcome: saved.code }))

        return saved.ok ? saved.scenario : null
      },
      fetch: (id: string, scope: ScenarioScope) =>
        invoke('claudeScenarios:fetch', { projectId, id, scope }),
      remove: (id: string, scope: ScenarioScope) =>
        said(invoke('claudeScenarios:delete', { projectId, id, scope })),
      duplicate: (id: string, scope: ScenarioScope) =>
        said(invoke('claudeScenarios:duplicate', { projectId, id, scope })),
      place: (move: { id: string; from: ScenarioScope; to: ScenarioScope; before: string }) =>
        said(invoke('claudeScenarios:place', { projectId, ...move })),
      draft: (draftId: string, description: string, scope: ScenarioScope) =>
        invoke('claudeScenarios:draft', { projectId, draftId, description, scope }),
      cancelDraft: (draftId: string) => void invoke('claudeScenarios:cancelDraft', { draftId }),
      start: async (id: string, scope: ScenarioScope, inputs: Record<string, string>) => {
        const started = await invoke('claudeScenarios:start', { projectId, id, scope, inputs })

        // Вкладку прогона открывает главный процесс: полоса придёт событием состояния.
        if (!started.ok) updateHub(project.rootPath, () => ({ outcome: started.code }))

        return started.ok
      },
      enqueue: (
        id: string,
        scope: ScenarioScope,
        inputs: Record<string, string>,
        afterSuccess: boolean,
      ) => said(invoke('claudeScenarios:enqueue', { projectId, id, scope, inputs, afterSuccess })),
      queue: (action: ScenarioQueueAction) =>
        said(invoke('claudeScenarios:queue', { projectId, action })),
      schedule: (hour: ScenarioHourRequest) =>
        said(invoke('claudeScenarios:schedule', { projectId, hour })),
      unschedule: (scheduleId: string) =>
        said(invoke('claudeScenarios:unschedule', { projectId, scheduleId })),
      control: (runId: string, action: ScenarioRunControl) =>
        void invoke('claudeScenarios:control', { projectId, runId, action }),
      carryOn: (runId: string) => said(invoke('claudeScenarios:carryOn', { projectId, runId })),
      answer: (runId: string, allow: boolean, text: string) =>
        void invoke('claudeScenarios:answer', { projectId, runId, allow, text }),
      tell: (runId: string, text: string, images: ImageAttachment[], tokens?: unknown) =>
        said(invoke('claudeScenarios:tell', { projectId, runId, text, images, tokens })),
      deleteRun: (runId: string) => said(invoke('claudeScenarios:deleteRun', { projectId, runId })),
      starRun: (runId: string, starred: boolean) =>
        said(invoke('claudeScenarios:starRun', { projectId, runId, starred })),
      loadEarlier: async (runId: string, key: string, conversationId: string) => {
        const page = await invoke('claudeScenarios:log', {
          projectId,
          runId,
          key,
          conversationId,
          earlier: true,
        })

        // found - только с первого ответа (как в ACC): пустой ответ пути наверх не стирает
        // уже открытый лог экраном «записи нет».
        queryClient.setQueryData<StepLogPage>(QUERY_KEYS.claudeStepLog(runId, key), (open) =>
          page.found || !open ? page : open,
        )
      },
      openTab: (runId: string | null) => {
        // Открытие прогона из хаба - открытие, а не возврат: лента встаёт на настоящее.
        if (runId) {
          useScenariosStore.getState().setPlace(runId, null)
          useScenariosStore.getState().setPage(runId, { kind: 'timeline' })
        }

        return state(invoke('claudeScenarios:openTab', { projectId, runId }))
      },
      openChat: (runId: string) => state(invoke('claudeScenarios:openChat', { projectId, runId })),
    }
  }, [project.id, project.rootPath, queryClient, updateHub])
}
