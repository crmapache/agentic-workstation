import { useState } from 'react'
import { Undo2, Eraser, Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SECRET_LIMITS } from '@shared/secrets'

import { Button } from '@agentic-workstation/ui/Button'
import { TextArea } from '@agentic-workstation/ui/TextArea'

import { REMOVED, UNTOUCHED } from '../EntryForm.constants'
import styles from '../EntryForm.module.scss'
import type { NoteInputProps } from '../EntryForm.types'

/**
 * Заметка записи. Сохранённую окно не знает: поле пустое («Unchanged»), набранное заменит её
 * целиком. Поправить кусок - «Edit saved note» достаёт её в поле; Remove стирает при сохранении.
 */
export const NoteInput = ({ state, filled, onLoad, onChange }: NoteInputProps) => {
  const { t } = useTranslation()
  const [isLoading, setIsLoading] = useState(false)
  const isKept = filled && !state.removed && state.text === ''
  const placeholder = state.removed
    ? t('vault.form.removed')
    : filled
      ? t('vault.form.unchanged')
      : undefined

  const handleLoad = async () => {
    setIsLoading(true)

    const value = await onLoad()

    setIsLoading(false)

    if (value !== null) onChange({ text: value, removed: false })
  }

  return (
    <div className={styles.stack}>
      <TextArea
        label={t('vault.form.note')}
        value={state.text}
        placeholder={placeholder}
        maxLength={SECRET_LIMITS.note}
        onChange={(text) => onChange({ text, removed: false })}
      />
      {filled && (
        <div className={styles.inlineActions}>
          {isKept && (
            <Button
              size="sm"
              variant="ghost"
              icon={Pencil}
              disabled={isLoading}
              onClick={() => void handleLoad()}>
              {t('vault.form.loadNote')}
            </Button>
          )}
          {state.removed ? (
            <Button size="sm" variant="ghost" icon={Undo2} onClick={() => onChange(UNTOUCHED)}>
              {t('vault.form.keep')}
            </Button>
          ) : (
            <Button size="sm" variant="ghost" icon={Eraser} onClick={() => onChange(REMOVED)}>
              {t('vault.form.remove')}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
