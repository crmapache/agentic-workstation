import { useTranslation } from 'react-i18next'

import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'

import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../lib/provider-panels.constants'
import type { ChatMenuProps } from './ChatMenu.types'

/**
 * Выбор провайдера для нового чата из календаря: «Ask AI» у накладки и «в новый чат» у встречи.
 * Кнопка - у вызывающего, здесь панель с пунктами: не установленный провайдер виден, но погашен.
 */
export const ChatMenu = ({
  popoverProps,
  isOpen,
  label,
  targets,
  canStart,
  onPick,
}: ChatMenuProps) => {
  const { t } = useTranslation()

  return (
    <Popover {...popoverProps}>
      {isOpen && (
        <Menu label={label} autoFocus>
          {targets.map(({ provider, missing }) => (
            <MenuItem
              key={provider}
              icon={PROVIDER_ICONS[provider]}
              label={t(PROVIDER_LABEL_KEYS[provider])}
              description={
                !canStart
                  ? t('calendar.chat.noProject')
                  : missing
                    ? t('common.notInstalled')
                    : undefined
              }
              wrapDescription={!canStart}
              disabled={!canStart || missing}
              onSelect={() => onPick(provider)}
            />
          ))}
        </Menu>
      )}
    </Popover>
  )
}
