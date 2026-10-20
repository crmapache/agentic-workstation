import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ScenarioInput } from '@shared/claude-scenarios'

import { Button } from '@amazing-ide/ui/Button'

import { NAME_SAMPLE } from '../ScenarioEditor.constants'
import styles from '../ScenarioEditor.module.scss'
import type { InputsPaneProps } from '../ScenarioEditor.types'
import { inputMention } from '../ScenarioEditor.utils'
import { blankInput } from '../../scenarios-blank.utils'
import { InputRow } from './InputRow'

/** Что сценарий спрашивает перед запуском: ответы встают в промпты на место `{{имя}}`. */
export const InputsPane = ({ inputs, onInputs }: InputsPaneProps) => {
  const { t } = useTranslation()

  const handleInput = (inputId: string, patch: Partial<ScenarioInput>) =>
    onInputs((list) => list.map((input) => (input.id === inputId ? { ...input, ...patch } : input)))

  const handleRemove = (inputId: string) =>
    onInputs((list) => list.filter((input) => input.id !== inputId))

  const handleAdd = () => onInputs((list) => [...list, blankInput()])

  return (
    <>
      <div className={styles.paneHead}>
        <div className={styles.paneLabel}>
          <span className={styles.paneLabelText}>
            {t('claudeCode.scenarios.editor.inputs.title')}
          </span>
          <span className={styles.paneRule} />
        </div>
        <Button size="sm" variant="secondary" icon={Plus} onClick={handleAdd}>
          {t('claudeCode.scenarios.editor.inputs.add')}
        </Button>
      </div>
      <p className={styles.note}>
        {t('claudeCode.scenarios.editor.inputs.hint', { example: inputMention(NAME_SAMPLE) })}
      </p>
      {inputs.length === 0 ? (
        <p className={styles.empty}>{t('claudeCode.scenarios.editor.inputs.none')}</p>
      ) : (
        inputs.map((input) => (
          <InputRow
            key={input.id}
            input={input}
            onInput={(patch) => handleInput(input.id, patch)}
            onRemove={() => handleRemove(input.id)}
          />
        ))
      )}
    </>
  )
}
