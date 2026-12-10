import { useTranslation } from 'react-i18next'

import { shownUsage } from '@shared/account-usage'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'

import { useConversationActions } from '../conversation-actions.hooks'
import { usePanelPrefs, usePanelState, usePanelCapabilities } from '../panel.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './MetersScreen.module.scss'
import { toggleMeter, meterChoices } from './MetersScreen.utils'

/**
 * Settings → Usage meters: какие показания стоят справа под полем ввода - каждое кольцо
 * лимита и токены за день, отметкой. По умолчанию видно всё; снятая отметка прячет
 * показание во всех вкладках сразу.
 */
export const MetersScreen = () => {
  const { t } = useTranslation()
  const { hiddenMeters, modelLimits } = usePanelPrefs()
  const { data: state } = usePanelState()
  const { setPrefs } = useConversationActions()
  const current = state?.accounts.usage[state.accounts.current]
  // Окна одной модели, выключенные в Settings → Model limits, здесь и не предлагаются (ADR 0178).
  const usage = current && shownUsage(current, modelLimits)
  const choices = meterChoices(usage, t, usePanelCapabilities().todayTokens)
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
