import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { Switch } from '@agentic-workstation/ui/Switch'

import { useConversationActions } from '../conversation-actions.hooks'
import { usePanelPrefs, usePanelState } from '../panel.queries'
import { PanelScreen } from '../PanelScreen/PanelScreen'
import styles from './ModelLimitsScreen.module.scss'
import { modelLimitsHint } from './ModelLimitsScreen.utils'

/**
 * Settings → Model limits: видны ли лимиты одной модели («Week · Fable») - на экране аккаунтов,
 * под полем ввода, в Usage meters и на телефоне разом (ADR 0178). Лимиты тарифа не прячутся:
 * работу целиком останавливают они.
 */
export const ModelLimitsScreen = () => {
  const { t } = useTranslation()
  const { modelLimits } = usePanelPrefs()
  const { data: state } = usePanelState()
  const { setPrefs } = useConversationActions()
  const usage = state?.accounts.usage[state.accounts.current]

  return (
    <PanelScreen title={t('agentPanel.menu.titles.modelLimits.title')}>
      <Card>
        <div className={styles.row}>
          <Switch
            label={t('agentPanel.modelLimits.label')}
            description={modelLimitsHint(usage, t)}
            checked={modelLimits}
            onChange={(value) => void setPrefs({ modelLimits: value })}
          />
        </div>
      </Card>
    </PanelScreen>
  )
}
