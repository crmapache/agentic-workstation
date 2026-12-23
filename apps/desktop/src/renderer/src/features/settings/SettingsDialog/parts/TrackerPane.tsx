import { useTranslation } from 'react-i18next'

import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'

import { useIdePrefs, useSetIdePrefs } from '../../../../state/ide-prefs.queries'
import { AiChainCard } from './AiChainCard'

/**
 * Раздел «Tracker» (ADR 0275): кто сортирует задачи группы пунктом «Sort with AI» - провайдер,
 * модель и усилие с запасными. Своя цепочка, а не служебный ИИ из раздела AI: там дешёвая модель на
 * мелкие проверки, а порядок дел - суждение, и модель под него человек выбирает отдельно.
 */
export const TrackerPane = () => {
  const { t } = useTranslation()
  const { trackerSortAi } = useIdePrefs()
  const save = useSetIdePrefs()

  return (
    <Section
      title={t('settings.sections.tracker')}
      description={t('settings.tracker.description')}
      help={
        <HelpButton
          label={t('settings.tracker.helpLabel')}
          title={t('settings.tracker.sortTitle')}
          text={t('settings.tracker.help')}
          closeLabel={t('common.close')}
        />
      }>
      <AiChainCard
        title={t('settings.tracker.sortTitle')}
        primary={t('settings.tracker.primary')}
        chain={trackerSortAi}
        onChange={(chain) => void save({ trackerSortAi: chain })}
      />
    </Section>
  )
}
