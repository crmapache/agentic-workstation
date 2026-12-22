import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Notice } from '@agentic-workstation/ui/Notice'

import { useConversationActions } from '../conversation-actions.hooks'
import { usePanelPrefs, useIgnoresContextWindow } from '../panel.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import { WINDOW_FULL, WINDOW_COMPACT } from './ContextWindowScreen.constants'
import styles from './ContextWindowScreen.module.scss'
import { exactTokens, windowLabel, isCustomWindow } from './ContextWindowScreen.utils'
import { CustomWindow } from './parts/CustomWindow'

/**
 * Settings → Context window (ADR 0267): при скольких токенах Claude Code сжимает разговор. Одно
 * на машину, для всех моделей и проектов. Строка Custom только открывает поле: отметка переходит
 * на неё, когда число сохранено, - до того действует прежний выбор.
 */
export const ContextWindowScreen = () => {
  const { t } = useTranslation()
  const { contextWindow } = usePanelPrefs()
  const isOutdated = useIgnoresContextWindow()
  const { setPrefs } = useConversationActions()
  const [isTyping, setIsTyping] = useState(false)
  const custom = isCustomWindow(contextWindow) ? contextWindow : null

  // Поле закрывается, когда выбор уже встал: раньше оно на миг пропадало бы и рисовалось заново.
  const handlePick = async (value: number | null) => {
    if (await setPrefs({ contextWindow: value })) setIsTyping(false)
  }

  return (
    <PanelScreen title={t('agentPanel.menu.titles.contextWindow.title')}>
      {isOutdated && (
        <div className={styles.outdated}>
          <Notice tone="warning" role="note">
            {t('agentPanel.contextWindow.outdated')}
          </Notice>
        </div>
      )}
      <Menu label={t('agentPanel.menu.titles.contextWindow.title')} autoFocus>
        <MenuItem
          selection="single"
          checked={contextWindow === null}
          label={t('agentPanel.contextWindow.default')}
          description={t('agentPanel.contextWindow.defaultSub')}
          onSelect={() => void handlePick(null)}
        />
        <MenuItem
          selection="single"
          checked={contextWindow === WINDOW_FULL}
          label={windowLabel(WINDOW_FULL)}
          description={t('agentPanel.contextWindow.millionSub')}
          onSelect={() => void handlePick(WINDOW_FULL)}
        />
        <MenuItem
          selection="single"
          checked={contextWindow === WINDOW_COMPACT}
          label={windowLabel(WINDOW_COMPACT)}
          description={t('agentPanel.contextWindow.compactSub')}
          onSelect={() => void handlePick(WINDOW_COMPACT)}
        />
        <MenuItem
          selection="single"
          checked={custom !== null}
          label={t('agentPanel.contextWindow.custom')}
          description={
            custom === null
              ? t('agentPanel.contextWindow.customSub')
              : t('agentPanel.contextWindow.customNow', { tokens: exactTokens(custom) })
          }
          onSelect={() => setIsTyping(true)}
        />
      </Menu>
      {(isTyping || custom !== null) && (
        <CustomWindow
          saved={custom}
          autoFocus={isTyping}
          onSave={(tokens) => void handlePick(tokens)}
        />
      )}
    </PanelScreen>
  )
}
