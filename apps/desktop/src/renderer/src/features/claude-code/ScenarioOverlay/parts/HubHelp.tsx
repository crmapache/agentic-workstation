import { useTranslation } from 'react-i18next'

import { HELP_ITEMS, SLOT_SAMPLE, INPUT_SAMPLE } from '../ScenarioOverlay.constants'
import { useOverlayDesk } from '../ScenarioOverlay.hooks'
import styles from '../ScenarioOverlay.module.scss'
import type { HubHelpProps } from '../ScenarioOverlay.types'
import { ScenarioOverlayCard } from '../../ScenarioOverlayCard/ScenarioOverlayCard'

/**
 * Справка хаба (Help в ACC): несколько коротких абзацев о том, что такое сценарий и всё вокруг
 * него, - за знаком вопроса, а не поперёк экрана: прочитать её нужно один раз.
 */
export const HubHelp = ({ project }: HubHelpProps) => {
  const { t } = useTranslation()
  const { close } = useOverlayDesk(project)

  return (
    <ScenarioOverlayCard title={t('claudeCode.scenarios.forms.help.title')} onClose={close}>
      <div className={styles.help}>
        {HELP_ITEMS.map((item) => (
          <p key={item} className={styles.helpLine}>
            <span className={styles.helpLead}>
              {t(`claudeCode.scenarios.forms.help.items.${item}.lead`)}
            </span>{' '}
            {t(`claudeCode.scenarios.forms.help.items.${item}.text`, {
              slot: SLOT_SAMPLE,
              input: INPUT_SAMPLE,
            })}
          </p>
        ))}
      </div>
    </ScenarioOverlayCard>
  )
}
