import { History, Settings2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@amazing-ide/ui/IconButton'

import { useClaudeCodeStore } from '../claude-code.store'

/**
 * Две кнопки меню в шапке панели: история открывает боковое меню сразу на прошлых
 * разговорах, ползунки - на его корне (MCP, плагины, аккаунты, настройки).
 */
export const PanelMenu = () => {
  const { t } = useTranslation()
  const openMenu = useClaudeCodeStore((store) => store.openMenu)

  return (
    <>
      <IconButton
        icon={History}
        label={t('claudeCode.history')}
        onClick={() => openMenu('history')}
      />
      <IconButton icon={Settings2} label={t('claudeCode.menu.open')} onClick={() => openMenu()} />
    </>
  )
}
