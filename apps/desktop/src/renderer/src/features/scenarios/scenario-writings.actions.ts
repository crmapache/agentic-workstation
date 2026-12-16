import type { ScenarioWriting } from '@shared/scenario-view'
import type { ScenarioScope } from '@shared/scenarios'
import { useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { QUERY_KEYS } from '../../state/query-keys'
import { useScenariosStore } from './scenarios.store'
import { useAuthorStore } from './AuthorModal/AuthorModal.store'

/**
 * Сценарии, которые ИИ пишет в фоне (ADR 0213): начать, повторить, убрать плашку и открыть отказ
 * окном нового сценария. Ответ главного процесса - плашки всех проектов - сразу в кэш.
 */
export const useScenarioWritingActions = () => {
  const queryClient = useQueryClient()
  const wrote = (writings: ScenarioWriting[]) =>
    queryClient.setQueryData(QUERY_KEYS.scenarioWritings, writings)

  return {
    write: async (projectId: string, description: string, scope: ScenarioScope) =>
      wrote(await invoke('scenarios:write', { projectId, description, scope })),
    retry: async (writingId: string) =>
      wrote(await invoke('scenarios:retryWriting', { writingId })),
    /** Отменить письмо ИИ или убрать его отказ. */
    drop: async (writingId: string) => wrote(await invoke('scenarios:dropWriting', { writingId })),
    /** Отказ - окном нового сценария: те же слова и полка, причина под полем. */
    rewrite: (writing: ScenarioWriting) => {
      useAuthorStore.getState().update({ description: writing.description, scope: writing.scope })
      useScenariosStore.getState().open({ kind: 'author', seed: writing })
    },
  }
}
