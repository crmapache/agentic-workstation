import { Link, Check, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ProviderId } from '@shared/providers'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { PROVIDER_ICONS, PROVIDER_LABEL_KEYS } from '../../../lib/provider-panels.constants'
import { chatTriggerProps } from '../../../state/chat-targets.utils'
import { useNoticeTools } from './NoticeTools.hooks'
import type { NoticeToolsProps } from './NoticeTools.types'

/**
 * Два значка шапки уведомления: «в новый чат» - сразу к провайдеру, чья панель открыта, иначе с
 * выбором (ADR 0271) - и «Copy link». Стоят у открытого и закрытого, в ленте, в окне прогона и в
 * углу окна: сослаться чаще всего нужно на то, на что уже ответили. Кнопок самого уведомления не
 * занимают.
 */
export const NoticeTools = ({ item }: NoticeToolsProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { targets, opened, canStart, startChat, isCopied, copyLink } = useNoticeTools(item)

  const handleStart = (provider: ProviderId) => () => {
    popover.close()
    startChat(provider)
  }

  return (
    <>
      <IconButton
        {...chatTriggerProps(opened, popover.triggerProps, startChat)}
        icon={MessageSquarePlus}
        size="sm"
        label={
          opened
            ? t('inbox.actions.newChatIn', { provider: t(PROVIDER_LABEL_KEYS[opened]) })
            : t('inbox.actions.newChat')
        }
      />
      <IconButton
        icon={isCopied ? Check : Link}
        size="sm"
        label={isCopied ? t('inbox.link.done') : t('inbox.actions.copyLink')}
        onClick={copyLink}
      />
      <Popover {...popover.popoverProps}>
        {popover.isOpen && (
          <Menu label={t('inbox.actions.newChatWith')} autoFocus>
            {targets.map(({ provider, missing }) => (
              <MenuItem
                key={provider}
                icon={PROVIDER_ICONS[provider]}
                label={t(PROVIDER_LABEL_KEYS[provider])}
                description={missing ? t('common.notInstalled') : undefined}
                disabled={!canStart || missing}
                onSelect={handleStart(provider)}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </>
  )
}
