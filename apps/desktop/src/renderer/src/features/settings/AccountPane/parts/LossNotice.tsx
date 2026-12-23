import { useTranslation } from 'react-i18next'

import { Notice } from '@agentic-workstation/ui/Notice'

import type { LossNoticeProps } from '../AccountPane.types'

/** Компьютер вне аккаунта не по своей воле: убрали, аккаунт удалён или ждёт входа. */
export const LossNotice = ({ loss }: LossNoticeProps) => {
  const { t } = useTranslation()

  return (
    <Notice tone="warning" label={t(`account.loss.${loss}.label`)}>
      {t(`account.loss.${loss}.text`)}
    </Notice>
  )
}
