import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { CloudModal } from '../CloudModal/CloudModal'
import { cloudIcon } from '../CloudModal/CloudModal.utils'
import { useCloudState } from '../../../state/cloud.queries'

/**
 * Значок облака в шапке трекера и хранилища: состояние синхронизации видно сразу, нажатие - окно
 * аккаунта. Пока ключ аккаунта не сохранён, значок зовёт светом: без ключа ни доски, ни пароли не
 * вернуть. Аккаунта нет (ключ пропал, нет связки ключей) - звать сохранять нечего.
 */
export const CloudButton = () => {
  const { t } = useTranslation()
  const { data: cloud } = useCloudState()
  const [isOpen, setIsOpen] = useState(false)

  if (!cloud) return null

  return (
    <>
      <IconButton
        icon={cloudIcon(cloud.status)}
        label={t('cloud.button', { status: t(`cloud.status.${cloud.status}`) })}
        call={
          cloud.accountId !== null && !cloud.keySaved && cloud.status !== 'off' ? 'attention' : null
        }
        onClick={() => setIsOpen(true)}
      />
      {isOpen && <CloudModal onClose={() => setIsOpen(false)} />}
    </>
  )
}
