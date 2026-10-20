import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { Scenario, ScenarioCode } from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

import { blankStage } from '../scenarios-blank.utils'
import { withoutStage } from '../scenarios-editor.utils'
import { useScenariosView, useScenarioActions } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import type { EditorPlace, ScenarioEdit } from '../scenarios.types'

/**
 * Редактор поверх стора хаба: черновик и место лежат в hub.edit, а не в компоненте - вкладка
 * размонтируется от взгляда на соседнюю, и наполовину написанный сценарий пропал бы. Каждое
 * нажатие - updateHub с функцией от того, что в сторе сейчас, а не от снимка рендера.
 */
export const useScenarioEditor = (project: Project) => {
  const { t } = useTranslation()
  const path = project.rootPath
  const edit = useScenariosStore((store) => store.hubs[path]?.edit ?? null)
  const updateHub = useScenariosStore((store) => store.updateHub)
  const actions = useScenarioActions(project)
  // Пока хаб не пришёл, полку проекта не запрещаем: отказ, если что, скажет главный процесс.
  const canShare = useScenariosView(project).data?.canShare ?? true
  const [saving, setSaving] = useState(false)
  // Отказ этого сохранения - здесь же, над правкой: пока открыт редактор, хаб свою плашку прячет.
  const [refusal, setRefusal] = useState<ScenarioCode | null>(null)

  const update = (change: (one: ScenarioEdit) => Partial<ScenarioEdit>) =>
    updateHub(path, (hub) => (hub.edit ? { edit: { ...hub.edit, ...change(hub.edit) } } : {}))

  const change = (next: (draft: Scenario) => Scenario) =>
    update((one) => ({ draft: next(one.draft) }))

  const place = (at: EditorPlace) => update(() => ({ at }))

  const addStage = () =>
    update((one) => {
      const stage = blankStage(
        t('claudeCode.scenarios.editor.stage.newTitle', { number: one.draft.stages.length + 1 }),
      )

      return {
        draft: { ...one.draft, stages: [...one.draft.stages, stage] },
        at: { part: 'stage', stageId: stage.id },
      }
    })

  const removeStage = (stageId: string) =>
    update((one) => ({ draft: withoutStage(one.draft, stageId), at: { part: 'name' } }))

  const close = () => updateHub(path, () => ({ edit: null, band: 'scenarios' }))

  // Сохраняется то, что в сторе на момент нажатия; полку переносит главный процесс.
  const save = async () => {
    const draft = useScenariosStore.getState().hubs[path]?.edit?.draft

    if (!draft || saving) return

    setSaving(true)
    setRefusal(null)

    try {
      const stored = await actions.save(draft, draft.scope)

      if (stored) {
        close()

        return
      }

      // Отказ переезжает из стора сюда: иначе, закрыв редактор, человек увидел бы его ещё раз
      // плашкой хаба - про сохранение, которое уже не важно.
      setRefusal(useScenariosStore.getState().hubs[path]?.outcome ?? 'scenarioNotWritten')
      updateHub(path, () => ({ outcome: null }))
    } catch (error) {
      console.warn('[scenarios] сценарий не сохранился:', error)
      setRefusal('scenarioNotWritten')
    } finally {
      setSaving(false)
    }
  }

  return {
    edit,
    canShare,
    saving,
    refusal,
    change,
    place,
    addStage,
    removeStage,
    close,
    save,
    dismissRefusal: () => setRefusal(null),
  }
}
