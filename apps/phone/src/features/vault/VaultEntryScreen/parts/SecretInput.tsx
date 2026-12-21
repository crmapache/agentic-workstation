import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TextField } from '@agentic-workstation/ui/TextField'

/**
 * Поле секрета: набранное скрыто точками, глаз показывает только то, что набрано здесь, - старое
 * значение телефон не знает. Пустое поле ничего не стирает: подсказка говорит, есть ли значение.
 */
export const SecretInput = ({
  label,
  filled,
  value,
  onChange,
}: {
  label: string
  filled: boolean
  value: string
  onChange: (value: string) => void
}) => {
  const { t } = useTranslation()
  const [shown, setShown] = useState(false)

  return (
    <TextField
      size="touch"
      type={shown ? 'text' : 'password'}
      label={label}
      placeholder={filled ? t('vault.filledHint') : t('vault.emptyHint2')}
      value={value}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      onChange={onChange}
      trailing={
        <IconButton
          size="sm"
          icon={shown ? EyeOff : Eye}
          label={shown ? t('vault.hideTyped') : t('vault.showTyped')}
          onClick={() => setShown((current) => !current)}
        />
      }
    />
  )
}
