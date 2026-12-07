import { useState } from 'react'
import type { FormEvent } from 'react'
import { LockKeyhole } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../PdfView.module.scss'
import type { PdfPasswordProps } from '../PdfView.types'

/**
 * Документ под паролем: поле пароля и «Open» вместо страниц. Пароль уходит только в pdf.js
 * этой вкладки и нигде не хранится; не подошёл - сказать под полем и дать ввести снова.
 */
export const PdfPassword = ({ wrong, onSubmit }: PdfPasswordProps) => {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (password) onSubmit(password)
  }

  return (
    <EmptyState
      icon={LockKeyhole}
      title={t('editor.pdf.passwordTitle')}
      description={t('editor.pdf.passwordText')}
      action={
        <form className={styles.password} onSubmit={handleSubmit}>
          <TextField
            type="password"
            label={t('editor.pdf.passwordLabel')}
            hideLabel
            value={password}
            error={wrong ? t('editor.pdf.passwordWrong') : undefined}
            autoFocus
            onChange={setPassword}
          />
          <Button type="submit" variant="primary" disabled={!password}>
            {t('editor.pdf.passwordOpen')}
          </Button>
        </form>
      }
    />
  )
}
