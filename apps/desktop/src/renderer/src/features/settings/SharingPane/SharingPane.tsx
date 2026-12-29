import { useTranslation } from 'react-i18next'

import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Section } from '@agentic-workstation/ui/Section'

import { useSharing } from '../../../state/sharing.queries'
import styles from './SharingPane.module.scss'
import { IssueCard } from './parts/IssueCard'
import { JoinedCard } from './parts/JoinedCard'
import { SharedKeysCard } from './parts/SharedKeysCard'

/**
 * Раздел «Shared accounts» (ADR 0309): выпустить ключ на свой аккаунт провайдера, следить за
 * выданными и вставить чужой. Работать на чужом аккаунте выбирают в панели провайдера, в списке его
 * аккаунтов.
 */
export const SharingPane = () => {
  const { t } = useTranslation()
  const { data: sharing } = useSharing()

  if (!sharing) return null

  return (
    <Section
      title={t('settings.sections.sharing')}
      description={t('sharing.description')}
      help={
        <HelpButton
          label={t('sharing.help.label')}
          title={t('sharing.help.title')}
          text={t('sharing.help.text')}
          closeLabel={t('common.close')}
        />
      }>
      <div className={styles.stack}>
        {!sharing.keysKept && (
          <Notice tone="warning" role="note">
            {t('sharing.notKept')}
          </Notice>
        )}
        <IssueCard offers={sharing.offers} />
        {sharing.shared.length > 0 && (
          <SharedKeysCard keys={sharing.shared} offers={sharing.offers} />
        )}
        <JoinedCard keys={sharing.joined} />
      </div>
    </Section>
  )
}
