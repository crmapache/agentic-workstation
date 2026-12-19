import { Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import { menuMark } from '../ConversationTabs.utils'
import { usePanelCliUpdate } from '../../cli-update.queries'
import { usePanelStore } from '../../panel.store'

/**
 * Кнопка бокового меню в шапке панели. Пока новая версия CLI ждёт или её установка не вышла (ADR
 * 0251), на кнопке точка - как на шестерёнке у обновления IDE, - и подсказка называет версию: без
 * неё о новой версии не узнать, не открыв меню.
 */
export const MenuButton = () => {
  const { t } = useTranslation()
  const openMenu = usePanelStore((store) => store.openMenu)
  const update = usePanelCliUpdate()
  const mark = menuMark(update)
  const label =
    mark === 'accent'
      ? t('agentPanel.menu.openWithUpdate', { version: update?.latest })
      : mark === 'danger'
        ? t('agentPanel.menu.openWithFailure')
        : t('agentPanel.menu.open')

  // Корень бокового меню: прошлые разговоры, коннекторы, плагины, аккаунты, настройки.
  return <IconButton icon={Settings2} label={label} mark={mark} onClick={() => openMenu()} />
}
