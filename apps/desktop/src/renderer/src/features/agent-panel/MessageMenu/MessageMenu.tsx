import { Ellipsis } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuSection } from '@agentic-workstation/ui/MenuSection'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import type { MessageMenuProps } from './MessageMenu.types'

/**
 * Три точки в углу карточки сообщения, как в ACC: действия с карточкой - в меню под ними,
 * на виду остаются только горящее (булавка, «стоп» чтения вслух) и копия своего сообщения;
 * копия ответа - пунктом меню (ADR 0122). Одна и та же у своего сообщения, у ответа и у
 * сообщения в очереди (ADR 0222), даже с одним пунктом: угол у всех карточек одинаковый.
 */
export const MessageMenu = ({ children }: MessageMenuProps) => {
  const { t } = useTranslation()
  const popover = usePopover()

  return (
    <>
      <IconButton
        {...popover.triggerProps}
        icon={Ellipsis}
        size="sm"
        label={t('agentPanel.message.more')}
        aria-haspopup="menu"
      />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={t('agentPanel.message.menu')} autoFocus>
            <MenuSection title={t('agentPanel.message.menuTitle')}>{children}</MenuSection>
          </Menu>
        )}
      </Popover>
    </>
  )
}
