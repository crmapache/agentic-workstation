import { useState } from 'react'
import type { FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../AccountPane.module.scss'
import type { RecoveryKeyFormProps } from '../AccountPane.types'

/**
 * Поле ключа восстановления с кнопкой: одно на вход со второго компьютера и на ключ без почты.
 * Отказ - под полем, и стирается первой же правкой.
 */
export const RecoveryKeyForm = ({ submitLabel, onSubmit }: RecoveryKeyFormProps) => {
  const { t } = useTranslation()
  const [key, setKey] = useState('')
  const [failure, setFailure] = useState<string>()

  const handleChange = (value: string) => {
    setKey(value)
    setFailure(undefined)
  }
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFailure(await onSubmit(key))
  }

  return (
    <form className={styles.actions} onSubmit={(event) => void handleSubmit(event)}>
      <div className={styles.field}>
        <TextField
          label={t('account.key.field')}
          hideLabel
          icon={KeyRound}
          placeholder={t('account.key.placeholder')}
          value={key}
          error={failure}
          onChange={handleChange}
        />
      </div>
      <Button type="submit" disabled={!key.trim()}>
        {submitLabel}
      </Button>
    </form>
  )
}
