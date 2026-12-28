import { useTranslation } from 'react-i18next'

import { Card } from '@agentic-workstation/ui/Card'
import { HelpButton } from '@agentic-workstation/ui/HelpButton'
import { Section } from '@agentic-workstation/ui/Section'

import styles from '../SettingsDialog.module.scss'
import { guardRows } from '../SettingsDialog.utils'
import { useAttachmentGuard } from '../../../../state/attachments.queries'
import { useWorkspace } from '../../../../state/workspace.queries'
import { GuardRow } from './GuardRow'

/**
 * Раздел «Attachments» (ADR 0302): из каких проектов ИИ прикладывает людям только проверенные файлы. По
 * строке на открытый проект и на закрытый, где замок стоит: снять его надо и там.
 */
export const AttachmentsPane = () => {
  const { t } = useTranslation()
  const guarded = useAttachmentGuard()
  const { data } = useWorkspace()

  return (
    <Section
      title={t('settings.sections.attachments')}
      description={t('settings.attachments.description')}
      help={
        <HelpButton
          label={t('settings.attachments.helpLabel')}
          title={t('settings.attachments.title')}
          text={t('settings.attachments.help')}
          closeLabel={t('common.close')}
        />
      }>
      <Card title={t('settings.attachments.title')}>
        <div className={styles.rows}>
          {guardRows(data?.projects ?? [], guarded).map((path) => (
            <GuardRow key={path} projectPath={path} isGuarded={guarded.includes(path)} />
          ))}
        </div>
      </Card>
    </Section>
  )
}
