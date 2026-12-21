import { Link, Check, MessageSquarePlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ProviderId } from '@shared/providers'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'

import { ChatMenu } from '../ChatMenu/ChatMenu'
import { useMeetingTools } from './MeetingTools.hooks'
import type { MeetingToolsProps } from './MeetingTools.types'

/**
 * Два значка шапки карточки встречи: «в новый чат» с выбором провайдера и «Copy link» - те же, что
 * у уведомления. Есть у любой встречи, и прошедшей: о ней чаще всего и спрашивают потом.
 */
export const MeetingTools = (props: MeetingToolsProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { targets, canStart, startChat, isCopied, copyLink } = useMeetingTools(props)

  const handlePick = (provider: ProviderId) => {
    popover.close()
    startChat(provider)
  }

  return (
    <>
      <IconButton
        {...popover.triggerProps}
        icon={MessageSquarePlus}
        size="sm"
        label={t('calendar.chat.start')}
      />
      <IconButton
        icon={isCopied ? Check : Link}
        size="sm"
        label={isCopied ? t('calendar.chat.copied') : t('calendar.chat.copyLink')}
        onClick={copyLink}
      />
      <ChatMenu
        popoverProps={popover.popoverProps}
        isOpen={popover.isOpen}
        label={t('calendar.chat.startWith')}
        targets={targets}
        canStart={canStart}
        onPick={handlePick}
      />
    </>
  )
}
