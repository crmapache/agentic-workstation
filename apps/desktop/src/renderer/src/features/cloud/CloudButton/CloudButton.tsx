import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { useCloudState } from '../../../state/cloud.queries'
import { cloudIcon } from '../../../state/cloud.utils'
import type { CloudButtonProps } from './CloudButton.types'

/**
 * Значок облака в шапке трекера и хранилища: состояние синхронизации видно сразу, нажатие -
 * раздел Account в настройках (ADR 0276). Пока ключ аккаунта не сохранён, значок зовёт светом: без ключа ни доски, ни пароли не
 * вернуть. Аккаунта нет (ключ пропал, нет связки ключей) - звать сохранять нечего.
 */
export const CloudButton = ({ onOpen }: CloudButtonProps) => {
  const { t } = useTranslation()
  const { data: cloud } = useCloudState()

  if (!cloud) return null

  return (
    <IconButton
      icon={cloudIcon(cloud.status)}
      label={t('cloud.button', { status: t(`cloud.status.${cloud.status}`) })}
      call={
        cloud.accountId !== null && !cloud.keySaved && cloud.status !== 'off' ? 'attention' : null
      }
      onClick={onOpen}
    />
  )
}
