import { useTranslation } from 'react-i18next'

import type { ScenarioDraftOutcome } from '@shared/claude-scenario-view'
import type { ScenarioScope } from '@shared/claude-scenarios'

import { blankScenario } from '../scenarios-blank.utils'
import { scopeFor, freshDraftId } from '../scenarios-forms.utils'
import { useScenarioActions } from '../scenarios.queries'
import { useScenariosHub, useScenariosStore } from '../scenarios.store'
import type { ProjectRef, ScenariosHub, ScenariosOverlay } from '../scenarios.types'
import { EDIT_AT_FIRST } from './ScenarioOverlay.constants'

/**
 * Что нужно каждой форме оверлея: действия проекта, «закрыть» и «переписать открытое». Набранное
 * живёт в hub.over, а не в состоянии формы: хаб размонтируется от взгляда на соседнюю вкладку.
 */
export const useOverlayDesk = (project: ProjectRef) => {
  const updateHub = useScenariosStore((store) => store.updateHub)
  const actions = useScenarioActions(project)
  const path = project.rootPath

  return {
    actions,
    close: () => updateHub(path, () => ({ over: { kind: 'none' } })),
    setOver: (over: ScenariosOverlay) => updateHub(path, () => ({ over })),
  }
}

/** Отказ IPC - тоже ответ, а не вечная полоса «пишет»: его слова встают на место ошибки. */
const askDraft = async (
  draft: () => Promise<ScenarioDraftOutcome>,
): Promise<ScenarioDraftOutcome> => {
  try {
    return await draft()
  } catch (error) {
    console.warn('[scenarios] черновик не пришёл:', error)

    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      cancelled: false,
    }
  }
}

/**
 * Новый сценарий (NewScenarioForm в ACC): описание и полка - в сторе на каждое нажатие, черновик
 * модели - номером запроса. Ответ кладётся, только если номер всё ещё тот: отменённый или
 * переспрошенный запрос не должен открыть редактор поверх того, что человек уже делает. Решение
 * принимает стор, а не компонент - ответ приходит и тогда, когда хаб уже размонтирован.
 */
export const useScenarioDraft = (project: ProjectRef, canShare: boolean) => {
  const { t } = useTranslation()
  const hub = useScenariosHub(project.rootPath)
  const updateHub = useScenariosStore((store) => store.updateHub)
  const actions = useScenarioActions(project)
  const scope = scopeFor(hub.newScope, canShare)
  const update = (change: (now: ScenariosHub) => Partial<ScenariosHub>) =>
    updateHub(project.rootPath, change)

  const write = async () => {
    const description = hub.description.trim()

    if (!description || hub.drafting) return

    const id = freshDraftId()

    update(() => ({ drafting: { id, since: Date.now() }, draftError: '' }))

    const outcome = await askDraft(() => actions.draft(id, description, scope))

    update((now): Partial<ScenariosHub> => {
      if (now.drafting?.id !== id) return {}
      if (!outcome.ok) return { drafting: null, draftError: outcome.cancelled ? '' : outcome.error }

      // Написанное не сохраняется: оно открывается черновиком, и Save жмёт человек.
      return {
        drafting: null,
        description: '',
        over: { kind: 'none' },
        edit: { draft: outcome.scenario, fresh: true, at: EDIT_AT_FIRST },
      }
    })
  }

  const stopDrafting = () => {
    if (hub.drafting) actions.cancelDraft(hub.drafting.id)
  }

  const cancel = () => {
    stopDrafting()
    update(() => ({ drafting: null }))
  }

  // Уйти с формы, пока модель пишет, - значит отказаться от черновика: открыться ему потом некуда.
  const leave = () => {
    stopDrafting()
    update(() => ({ drafting: null, draftError: '', over: { kind: 'none' } }))
  }

  const byHand = () =>
    update(() => ({
      over: { kind: 'none' },
      edit: {
        draft: blankScenario('', t('claudeCode.scenarios.forms.new.stageTitle'), scope),
        fresh: true,
        at: EDIT_AT_FIRST,
      },
    }))

  const describe = (description: string) => update(() => ({ description }))

  const choose = (newScope: ScenarioScope) => update(() => ({ newScope }))

  return { hub, scope, write, cancel, leave, byHand, describe, choose }
}
