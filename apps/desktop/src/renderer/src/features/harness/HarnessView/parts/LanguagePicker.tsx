import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { HarnessLanguage } from '@shared/harness'
import { HARNESS_LANGUAGES } from '@shared/harness'

import { DropdownButton } from '@agentic-workstation/ui/DropdownButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { LANGUAGE_ICON_SIZE } from '../HarnessView.constants'
import type { LanguagePickerProps } from '../HarnessView.types'
import { languageName } from '../HarnessView.utils'
import { useHarnessActions } from '../../harness.queries'

/**
 * Язык карточек (ADR 0185): по умолчанию язык интерфейса, человек выбирает свой один раз.
 * Имя языка - на нём самом («Русский»): его ищут глазами именно так.
 */
export const LanguagePicker = ({ state }: LanguagePickerProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const actions = useHarnessActions(state.projectPath)

  const handlePick = (language: HarnessLanguage) => {
    popover.close()
    actions.setLanguage(language)
  }

  return (
    <>
      <DropdownButton
        {...popover.triggerProps}
        leading={<Languages size={LANGUAGE_ICON_SIZE} aria-hidden />}
        label={languageName(state.language)}
        menuLabel={t('harness.language.label')}
      />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={t('harness.language.label')} autoFocus>
            {HARNESS_LANGUAGES.map((language) => (
              <MenuItem
                key={language}
                label={languageName(language)}
                selection="single"
                checked={language === state.language}
                onSelect={() => handlePick(language)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
