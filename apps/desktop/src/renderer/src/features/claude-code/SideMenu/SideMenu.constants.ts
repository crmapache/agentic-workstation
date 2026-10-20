import type { ComponentType } from 'react'

import type { MenuScreen, MenuScreenProps } from '../claude.types'
import { AccountsScreen } from '../AccountsScreen/AccountsScreen'
import { FeedbackLogScreen } from '../FeedbackLogScreen/FeedbackLogScreen'
import { FeedbackScreen } from '../FeedbackScreen/FeedbackScreen'
import { HistoryScreen } from '../HistoryScreen/HistoryScreen'
import { McpScreen } from '../McpScreen/McpScreen'
import { PluginsScreen } from '../PluginsScreen/PluginsScreen'
import { RemoteAboutScreen } from '../RemoteAboutScreen/RemoteAboutScreen'
import { RemoteScreen } from '../RemoteScreen/RemoteScreen'
import { SettingsList } from '../SettingsList/SettingsList'
import { SETTINGS_VIEWS } from '../SettingsList/SettingsList.constants'

/**
 * Экран за каждым пунктом меню. Корень рисует MenuRoot; экрана, которого здесь нет,
 * в меню и не видно: строка на него не показывается.
 */
export const SCREEN_VIEWS: Partial<Record<MenuScreen, ComponentType<MenuScreenProps>>> = {
  history: HistoryScreen,
  mcp: McpScreen,
  plugins: PluginsScreen,
  accounts: AccountsScreen,
  remote: RemoteScreen,
  remoteAbout: RemoteAboutScreen,
  settings: SettingsList,
  feedback: FeedbackScreen,
  feedbackLog: FeedbackLogScreen,
  ...SETTINGS_VIEWS,
}
