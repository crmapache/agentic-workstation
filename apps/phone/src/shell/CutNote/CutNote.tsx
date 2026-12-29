import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

/**
 * Просьба приехала не целиком (truncated): здесь только её начало. Ответить можно и так - решает
 * человек, как за столом (ADR 0307), - но что ответ накроет и то, чего здесь не видно, телефон
 * говорит - над просьбой, чтобы это было видно без прокрутки. Плашка - Notice дизайн-системы, как в окне IDE (ADR 0212).
 */
export const CutNote = () => {
  const { t } = useTranslation()

  return (
    <Notice tone="warning" role="note">
      {t('pending.cut')}
    </Notice>
  )
}
