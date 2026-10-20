import { CircleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { problemsOf } from '@shared/claude-scenario-rules'

import { Button } from '@amazing-ide/ui/Button'

import { livePlace } from '../scenarios-editor.utils'
import { GLYPH_SIZE, ICON_STROKE_WIDTH } from './ScenarioEditor.constants'
import { useScenarioEditor } from './ScenarioEditor.hooks'
import styles from './ScenarioEditor.module.scss'
import type { ScenarioEditorProps } from './ScenarioEditor.types'
import { EditorHeader } from './parts/EditorHeader'
import { EditorOutline } from './parts/EditorOutline'
import { EditorPane } from './parts/EditorPane'

/**
 * Редактор сценария (ScenarioEditor в ACC) на месте полос хаба: слева оглавление, справа
 * только правимая часть. Черновик и место - в сторе хаба (hub.edit): вкладка размонтируется
 * от взгляда на соседнюю, а возвращаться в начало сценария, в который зашли на три этапа, -
 * потеря. Сохранение - через главный процесс; отказ оставляет редактор открытым.
 */
export const ScenarioEditor = ({ project }: ScenarioEditorProps) => {
  const { t } = useTranslation()
  const editor = useScenarioEditor(project)
  const { edit } = editor

  if (!edit) return null

  const { draft } = edit
  const at = livePlace(draft, edit.at)
  const problems = problemsOf(draft)

  return (
    <div className={styles.scenarioEditor}>
      <EditorHeader
        draft={draft}
        fresh={edit.fresh}
        problems={problems}
        saving={editor.saving}
        onCancel={editor.close}
        onSave={() => void editor.save()}
      />
      {editor.refusal && (
        <div role="alert" className={styles.refusal}>
          <CircleAlert size={GLYPH_SIZE} strokeWidth={ICON_STROKE_WIDTH} aria-hidden />
          <span className={styles.refusalText}>
            {t(`claudeCode.scenarios.outcomes.${editor.refusal}`)}
          </span>
          <Button size="sm" variant="ghost" onClick={editor.dismissRefusal}>
            {t('claudeCode.scenarios.outcomes.dismiss')}
          </Button>
        </div>
      )}
      <div className={styles.body}>
        <EditorOutline
          draft={draft}
          at={at}
          problems={problems}
          onPlace={editor.place}
          onAddStage={editor.addStage}
        />
        <div key={at.part === 'stage' ? at.stageId : at.part} className={styles.pane}>
          <EditorPane
            draft={draft}
            at={at}
            canShare={editor.canShare}
            onChange={editor.change}
            onRemoveStage={editor.removeStage}
          />
        </div>
      </div>
    </div>
  )
}
