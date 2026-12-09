import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'

import type { SecretAnswerProps } from '../Capsule.types'

/**
 * Ответ на вопрос хранилища прямо в капсуле (ADR 0173): окно капсулы фокус не берёт, и клавиатура
 * остаётся в приложении, куда ИИ печатает секрет. «В этом чате» - только где ответ запомнится.
 */
export const SecretAnswer = ({ remember, onAnswer }: SecretAnswerProps) => {
  const { t } = useTranslation()

  const handleOnce = () => onAnswer('allowOnce')

  const handleChat = () => onAnswer('allowChat')

  const handleDeny = () => onAnswer('deny')

  return (
    <>
      <Button variant="primary" size="sm" onClick={handleOnce}>
        {t('computer.capsule.secret.once')}
      </Button>
      {remember && (
        <Button variant="secondary" size="sm" onClick={handleChat}>
          {t('computer.capsule.secret.chat')}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={handleDeny}>
        {t('computer.capsule.secret.deny')}
      </Button>
    </>
  )
}
