import { useTranslation } from 'react-i18next'

import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'

import { useIdePrefs, useSetIdePrefs } from '../../../../state/ide-prefs.queries'
import { AiChainCard } from './AiChainCard'

/**
 * Раздел «Git»: кто пишет сообщение коммита у кнопки Commit and push в шапке - провайдер, модель
 * и усилие с запасными. Всё меняется сразу, со следующего нажатия.
 */
export const GitPane = () => {
  const { t } = useTranslation()
  const { commitAi } = useIdePrefs()
  const save = useSetIdePrefs()

  return (
    <Section
      title={t('settings.sections.git')}
      description={t('settings.git.description')}
      help={
        <HelpButton
          label={t('settings.git.helpLabel')}
          title={t('settings.git.commitTitle')}
          text={t('settings.git.help')}
          closeLabel={t('common.close')}
        />
      }>
      <AiChainCard
        title={t('settings.git.commitTitle')}
        primary={t('settings.git.primary')}
        chain={commitAi}
        onChange={(chain) => void save({ commitAi: chain })}
      />
    </Section>
  )
}
