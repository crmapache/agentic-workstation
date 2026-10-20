import { useTranslation } from 'react-i18next'

import { TextField } from '@amazing-ide/ui/TextField'

import styles from '../ScenarioOverlay.module.scss'
import type { InputFieldsProps } from '../ScenarioOverlay.types'

/**
 * Вопросы сценария - по полю на вопрос (ScenarioInputs в ACC): один блок на три формы, потому что
 * вопрос во всех один - против чего делается этот круг работ. Поля приходят такими, какими их
 * дала форма: запуск и новый час открываются пустыми, правка часа - его же ответами.
 */
export const InputFields = ({ scenario, values, onChange }: InputFieldsProps) => {
  const { t } = useTranslation()
  // Безымянный вопрос в промпт не вписать: его не спрашивают (так же считает missingInputs).
  const inputs = scenario.inputs.filter((input) => input.name.trim())

  return (
    <>
      {inputs.map((input, index) => {
        const label = input.label || input.name

        return (
          <div key={input.id} className={styles.field}>
            {/* Подпись с меткой «обязательно» видна глазу; имя поля для скринридера - у самого поля. */}
            <span className={styles.fieldCaption} aria-hidden>
              {label}
              {input.required && (
                <span className={styles.mustFill}>{t('claudeCode.scenarios.forms.mustFill')}</span>
              )}
            </span>
            <TextField
              label={label}
              hideLabel
              value={values[input.name] ?? ''}
              placeholder={input.placeholder}
              aria-required={input.required}
              autoFocus={index === 0}
              onChange={(value) => onChange({ ...values, [input.name]: value })}
            />
          </div>
        )
      })}
    </>
  )
}
