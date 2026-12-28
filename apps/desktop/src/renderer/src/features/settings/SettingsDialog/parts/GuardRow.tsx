import { useTranslation } from 'react-i18next'

import { Switch } from '@agentic-workstation/ui/Switch'

import type { GuardRowProps } from '../SettingsDialog.types'
import { setAttachmentGuard } from '../../../../state/attachments.queries'
import { useProjectOwner } from '../../../../state/project-owner.hooks'
import { SettingRow } from './SettingRow'

/** Проект и его замок: имя, что сейчас разрешено, выключатель. */
export const GuardRow = ({ projectPath, isGuarded }: GuardRowProps) => {
  const { t } = useTranslation()
  const name = useProjectOwner(projectPath)?.name ?? projectPath

  const handleToggle = (on: boolean) => void setAttachmentGuard(projectPath, on)

  return (
    <SettingRow
      label={name}
      description={t(isGuarded ? 'settings.attachments.on' : 'settings.attachments.off')}>
      <Switch
        label={t('settings.attachments.switch', { name })}
        labelHidden
        checked={isGuarded}
        onChange={handleToggle}
      />
    </SettingRow>
  )
}
