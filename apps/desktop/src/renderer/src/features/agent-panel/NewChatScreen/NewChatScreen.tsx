import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'

import { usePickableModels } from '../models.hooks'
import { usePanelPrefs, usePanelCapabilities } from '../panel.queries'
import { usePanelStore } from '../panel.store'
import { NEW_CHAT_ROWS } from './NewChatScreen.constants'
import { rowHint, pinnedValue } from './NewChatScreen.utils'

/**
 * С чем рождается новая вкладка (Settings → New chats): строки и список за каждой. Справа -
 * закреплённое значение или «как выбрано в последний раз» (у быстрого режима - «как в настройках
 * CLI», и строка есть только у провайдера, который его умеет). Форк продолжает свой источник,
 * закреплённое его не трогает.
 */
export const NewChatScreen = () => {
  const { t } = useTranslation()
  const prefs = usePanelPrefs()
  const pickMenu = usePanelStore((store) => store.pickMenu)
  const models = usePickableModels()
  const { fastMode } = usePanelCapabilities()
  const rows = NEW_CHAT_ROWS.filter((row) => row.field !== 'fast' || fastMode)

  return (
    <Menu label={t('agentPanel.menu.titles.newChat.title')} autoFocus>
      {rows.map((row) => {
        const pinned = pinnedValue(prefs, row.field)

        return (
          <MenuItem
            key={row.field}
            icon={row.icon}
            iconTone="neutral"
            label={t(`agentPanel.newChats.rows.${row.field}.label`)}
            description={t(`agentPanel.newChats.rows.${row.field}.sub`)}
            hint={rowHint(row.field, pinned, models, t)}
            chevron
            onSelect={() => pickMenu(row.screen)}
          />
        )
      })}
    </Menu>
  )
}
