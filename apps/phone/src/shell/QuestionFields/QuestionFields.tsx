import { useTranslation } from 'react-i18next'

import { TextField } from '@agentic-workstation/ui/TextField'

import { OptionList } from '../OptionList/OptionList'
import type { QuestionAnswersState } from './QuestionFields.hooks'
import styles from './QuestionFields.module.scss'
import type { AskedQuestion } from './QuestionFields.types'

/**
 * Вопросы с вариантами под палец: у каждого - варианты строками и свой ответ словами. Рисует и
 * вопрос хода в разговоре, и вопрос прогона задания в уведомлении (ADR 0259); кнопки ответа - у
 * того, кто зовёт.
 */
export const QuestionFields = ({
  questions,
  state,
}: {
  questions: readonly AskedQuestion[]
  state: QuestionAnswersState
}) => {
  const { t } = useTranslation()

  return questions.map((question, index) => (
    <div key={index} className={styles.question}>
      {question.header && <span className={styles.header}>{question.header}</span>}
      <p className={styles.lead}>{question.question}</p>
      <OptionList
        label={question.question}
        shape={question.multiSelect ? 'square' : 'circle'}
        options={question.options.map((option) => ({
          value: option.label,
          label: option.label,
          description: option.description,
        }))}
        isSelected={(label) => (state.picked[index] ?? []).includes(label)}
        onSelect={state.pick(index, question.multiSelect)}
      />
      <TextField
        size="touch"
        label={t('pending.question.own')}
        placeholder={t('pending.question.ownPlaceholder')}
        value={state.own[index] ?? ''}
        onChange={state.write(index)}
      />
    </div>
  ))
}
