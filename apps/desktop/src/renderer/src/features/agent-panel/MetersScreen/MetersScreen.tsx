import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'

import { useConversationActions } from '../conversation-actions.hooks'
import { usePanelPrefs } from '../panel.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import { useMeterChoices } from './MetersScreen.hooks'
import styles from './MetersScreen.module.scss'
import { toggleMeter } from './MetersScreen.utils'

/**
 * Settings → Usage meters: какие показания стоят справа под полем ввода - каждое кольцо
 * лимита и токены за день, отметкой. По умолчанию видно всё; снятая отметка прячет
 * показание во всех вкладках сразу. Показаний нет - нет и строки в Settings (SettingsList).
 */
export const MetersScreen = () => {
  const { t } = useTranslation()
  const { hiddenMeters } = usePanelPrefs()
  const { setPrefs } = useConversationActions()
  const { choices, usage } = useMeterChoices()
  const title = t('agentPanel.menu.titles.meters.title')

  const handleToggle = (key: string) =>
    void setPrefs({ hiddenMeters: toggleMeter(hiddenMeters, key) })

  return (
    <PanelScreen title={title}>
      <Menu label={title} autoFocus>
        {choices.map((choice) => (
          <MenuItem
            key={choice.key}
            selection="multiple"
            checked={!hiddenMeters.includes(choice.key)}
            label={choice.label}
            description={choice.description}
            onSelect={() => handleToggle(choice.key)}
          />
        ))}
      </Menu>
      {!usage && <p className={styles.note}>{t('agentPanel.meters.noLimits')}</p>}
    </PanelScreen>
  )
}
