import { useState } from 'react'
import { Eye, Dices, Undo2, Eraser, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { generatePassword, DEFAULT_PASSWORD_RECIPE } from '@shared/secret-password'

import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TextField } from '@agentic-workstation/ui/TextField'

import { REMOVED, UNTOUCHED } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { SecretInputProps } from '../EntryForm.types'
import { cryptoRandomBelow } from '../EntryForm.utils'

/**
 * Поле секрета: набранное скрыто точками, «глаз» показывает его, а у нетронутого сохранённого
 * достаёт значение для правки (onLoad). Generate - новый пароль, Remove - стереть сохранённое,
 * стрелка назад - передумать. Пустое поле у сохранённого - «Unchanged»: значение останется.
 */
export const SecretInput = ({
  label,
  hideLabel = false,
  state,
  filled,
  placeholder,
  maxLength,
  generate = false,
  removable = false,
  onLoad,
  onChange,
}: SecretInputProps) => {
  const { t } = useTranslation()
  const [isShown, setIsShown] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const isKept = filled && !state.removed && state.text === ''
  const canShow = isShown || state.text !== '' || (isKept && onLoad !== undefined)
  const shownPlaceholder = state.removed
    ? t('vault.form.removed')
    : filled
      ? t('vault.form.unchanged')
      : placeholder

  const handleToggle = async () => {
    if (isShown) {
      setIsShown(false)

      return
    }

    if (isKept && onLoad) {
      setIsLoading(true)

      const value = await onLoad()

      setIsLoading(false)

      if (value === null) return

      onChange({ text: value, removed: false })
    }

    setIsShown(true)
  }

  const handleGenerate = () => {
    onChange({ text: generatePassword(DEFAULT_PASSWORD_RECIPE, cryptoRandomBelow), removed: false })
    setIsShown(true)
  }

  const handleRemove = () => {
    onChange(REMOVED)
    setIsShown(false)
  }

  return (
    <div className={styles.secretRow}>
      <div className={styles.secretField}>
        <TextField
          label={label}
          hideLabel={hideLabel}
          type={isShown ? 'text' : 'password'}
          value={state.text}
          placeholder={shownPlaceholder}
          maxLength={maxLength}
          onChange={(text) => onChange({ text, removed: false })}
        />
      </div>
      <IconButton
        icon={isShown ? EyeOff : Eye}
        label={isShown ? t('vault.actions.hide') : t('vault.actions.show')}
        disabled={!canShow}
        busy={isLoading}
        onClick={() => void handleToggle()}
      />
      {generate && (
        <Button variant="secondary" icon={Dices} onClick={handleGenerate}>
          {t('vault.form.generate')}
        </Button>
      )}
      {removable &&
        filled &&
        (state.removed ? (
          <IconButton
            icon={Undo2}
            label={t('vault.form.keep')}
            onClick={() => onChange(UNTOUCHED)}
          />
        ) : (
          <IconButton icon={Eraser} label={t('vault.form.remove')} onClick={handleRemove} />
        ))}
    </div>
  )
}
