import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

/**
 * Вопрос пришёл урезанным (truncated) или карточкой: одобрить то, чего не видно целиком, телефон
 * не даёт - только отказ, а решить по-настоящему - за Mac. Плашка - Notice дизайн-системы, как в
 * окне IDE (ADR 0212).
 */
export const TooLongNote = () => {
  const { t } = useTranslation()

  return (
    <Notice tone="warning" role="note">
      {t('pending.tooLong')}
    </Notice>
  )
}
