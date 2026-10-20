import clsx from 'clsx'
import { X, Braces } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'
import { Switch } from '@amazing-ide/ui/Switch'
import { TextField } from '@amazing-ide/ui/TextField'

import { NAME_SAMPLE } from '../ScenarioEditor.constants'
import styles from '../ScenarioEditor.module.scss'
import type { InputRowProps } from '../ScenarioEditor.types'
import { isBadName, inputMention } from '../ScenarioEditor.utils'

/**
 * Один вопрос перед запуском: как его пишет промпт (`{{имя}}` - сверху, тем же цветом, что в
 * промпте), как он называется на форме, что подсказать в пустом поле и обязателен ли ответ.
 */
export const InputRow = ({ input, onInput, onRemove }: InputRowProps) => {
  const { t } = useTranslation()

  return (
    <div className={styles.block}>
      <div className={styles.blockHead}>
        <span className={clsx(styles.mention, styles.mentionInput)}>
          {inputMention(input.name || NAME_SAMPLE)}
        </span>
        <IconButton
          icon={X}
          size="sm"
          label={t('claudeCode.scenarios.editor.inputs.remove')}
          onClick={onRemove}
        />
      </div>
      <TextField
        label={t('claudeCode.scenarios.editor.inputs.name')}
        icon={Braces}
        value={input.name}
        placeholder={t('claudeCode.scenarios.editor.inputs.namePlaceholder')}
        error={isBadName(input.name) ? t('claudeCode.scenarios.editor.badName') : undefined}
        onChange={(name) => onInput({ name })}
      />
      <TextField
        label={t('claudeCode.scenarios.editor.inputs.label')}
        value={input.label}
        placeholder={t('claudeCode.scenarios.editor.inputs.labelPlaceholder')}
        onChange={(label) => onInput({ label })}
      />
      <TextField
        label={t('claudeCode.scenarios.editor.inputs.placeholder')}
        value={input.placeholder}
        placeholder={t('claudeCode.scenarios.editor.inputs.placeholderPlaceholder')}
        onChange={(placeholder) => onInput({ placeholder })}
      />
      <Switch
        label={t('claudeCode.scenarios.editor.inputs.required')}
        description={t('claudeCode.scenarios.editor.inputs.requiredHint')}
        checked={input.required}
        onChange={(required) => onInput({ required })}
      />
    </div>
  )
}
