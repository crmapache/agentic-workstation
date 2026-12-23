import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { CodeField } from '@agentic-workstation/ui/CodeField'

import { EMAIL_CODE_LENGTH } from '../AccountPane.constants'
import { useSecondsUntil } from '../AccountPane.hooks'
import styles from '../AccountPane.module.scss'
import type { StepCardProps } from '../AccountPane.types'
import { refusalText } from '../AccountPane.utils'
import type { AccountRefusal } from '../../../../state/account.queries'
import { useAccountActions } from '../../../../state/account.queries'

/**
 * Код из письма: шестая цифра проверяет его сама. Не подошёл - клетки пустеют и видно, сколько
 * попыток осталось; кончились или вышел срок - только новый код.
 */
export const CodeCard = ({ step }: StepCardProps<'code'>) => {
  const { t } = useTranslation()
  const { sendCode, checkCode, cancel } = useAccountActions()
  const [code, setCode] = useState('')
  const [wasWrong, setWasWrong] = useState(false)
  const [refusal, setRefusal] = useState<AccountRefusal>(null)
  const [isBusy, setIsBusy] = useState(false)
  const again = useSecondsUntil(step.againAt)
  const life = useSecondsUntil(step.expiresAt)
  const isLocked = step.triesLeft === 0 || life === 0
  const failure = refusalText(t, refusal)

  const handleCheck = async (value: string) => {
    setIsBusy(true)

    const answer = await checkCode(value)

    // Код подошёл - раздел уже на следующем шаге; сюда возвращается только неверный.
    setIsBusy(false)
    setRefusal(answer)
    setWasWrong(answer === null)
    setCode('')
  }
  const handleChange = (value: string) => {
    // Пока код проверяется, поле не гаснет (фокус остался бы ни с чем), а правки ждут ответа.
    if (isBusy) return

    setCode(value)
    if (value) setWasWrong(false)
    // Последняя цифра проверяет код сама.
    if (value.length === EMAIL_CODE_LENGTH) void handleCheck(value)
  }
  const handleAgain = async () => {
    setWasWrong(false)
    setCode('')
    setRefusal(await sendCode(step.email))
  }

  return (
    <Card>
      <div className={styles.step}>
        <h3 className={styles.title}>{t('account.code.title')}</h3>
        <p className={styles.text}>{t('account.code.text', { email: step.email })}</p>
        <CodeField
          label={t('account.code.field')}
          autoFocus
          value={code}
          disabled={isLocked}
          invalid={wasWrong}
          onChange={handleChange}
        />
        {(isLocked || wasWrong || failure) && (
          <p role="alert" className={styles.bad}>
            {failure ??
              (isLocked
                ? t('account.code.locked')
                : t('account.code.wrong', { count: step.triesLeft }))}
          </p>
        )}
        <div className={styles.actions}>
          <Button variant="ghost" onClick={() => void cancel()}>
            {t('account.code.anotherEmail')}
          </Button>
          <Button variant="ghost" disabled={again > 0} onClick={() => void handleAgain()}>
            {again > 0 ? t('account.code.againIn', { count: again }) : t('account.code.again')}
          </Button>
        </div>
      </div>
    </Card>
  )
}
