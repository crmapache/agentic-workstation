import { useState } from 'react'
import type { FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { contextWindowProblem } from '@shared/context-window'

import { Button } from '@agentic-workstation/ui/Button'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../ContextWindowScreen.module.scss'
import type { CustomWindowProps } from '../ContextWindowScreen.types'
import { exactTokens, parseTokens, problemText } from '../ContextWindowScreen.utils'

/**
 * Своё окно контекста числом. Негодное не сохраняется, а причина стоит под полем - после ухода из
 * него или Save, а не с первой цифры: «2» от «250000» ещё не ошибка.
 */
export const CustomWindow = ({ saved, autoFocus, onSave }: CustomWindowProps) => {
  const { t } = useTranslation()
  const [typed, setTyped] = useState(saved === null ? '' : exactTokens(saved))
  const [isChecked, setIsChecked] = useState(false)
  const tokens = parseTokens(typed)
  const problem = contextWindowProblem(tokens)
  const isEmpty = typed.trim() === ''

  const handleChange = (value: string) => {
    setTyped(value)
    setIsChecked(false)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsChecked(true)

    if (problem === null) onSave(tokens)
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.field}>
        <TextField
          label={t('agentPanel.contextWindow.field')}
          hideLabel
          value={typed}
          placeholder={t('agentPanel.contextWindow.placeholder')}
          autoFocus={autoFocus}
          error={isChecked && !isEmpty && problem ? problemText(problem, t) : undefined}
          onChange={handleChange}
          onBlur={() => setIsChecked(true)}
        />
      </div>
      <Button type="submit" variant="primary" disabled={isEmpty || tokens === saved}>
        {t('agentPanel.contextWindow.save')}
      </Button>
    </form>
  )
}
