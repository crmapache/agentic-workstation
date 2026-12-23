import { useState } from 'react'
import type { FormEvent } from 'react'
import { Cloud } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { TextField } from '@agentic-workstation/ui/TextField'

import styles from '../AccountPane.module.scss'
import type { SignInCardProps } from '../AccountPane.types'
import { refusalText } from '../AccountPane.utils'
import type { AccountRefusal } from '../../../../state/account.queries'
import { useAccountActions } from '../../../../state/account.queries'

/** Первый шаг: почта вместо пароля. Письмо уходит - раздел сам переходит к коду. */
export const SignInCard = ({ email: known }: SignInCardProps) => {
  const { t } = useTranslation()
  const { sendCode } = useAccountActions()
  const [email, setEmail] = useState(known)
  const [refusal, setRefusal] = useState<AccountRefusal>(null)
  const [isSending, setIsSending] = useState(false)

  const handleChange = (value: string) => {
    setEmail(value)
    setRefusal(null)
  }
  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSending(true)
    setRefusal(await sendCode(email))
    setIsSending(false)
  }

  return (
    <Card>
      <form className={styles.step} onSubmit={(event) => void handleSubmit(event)}>
        <Cloud className={styles.stepIcon} aria-hidden />
        <h3 className={styles.title}>{t('account.signIn.title')}</h3>
        <p className={styles.text}>{t('account.signIn.text')}</p>
        <div className={styles.actions}>
          <div className={styles.field}>
            <TextField
              label={t('account.signIn.email')}
              hideLabel
              type="email"
              placeholder={t('account.signIn.placeholder')}
              value={email}
              error={refusalText(t, refusal)}
              onChange={handleChange}
            />
          </div>
          <Button type="submit" variant="primary" disabled={isSending || !email.includes('@')}>
            {t(isSending ? 'account.signIn.sending' : 'account.signIn.send')}
          </Button>
        </div>
      </form>
    </Card>
  )
}
