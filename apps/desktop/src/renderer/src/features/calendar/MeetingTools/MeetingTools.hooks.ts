import { useTranslation } from 'react-i18next'

import { meetingChip, meetingLink } from '@shared/meeting-link'
import type { ProviderId } from '@shared/providers'

import { useCopy } from '../../../lib/clipboard.hooks'
import { useChatTargets } from '../../../state/chat-targets.hooks'
import { useChipLink } from '../../../state/chip-link.hooks'
import type { MeetingToolsProps } from './MeetingTools.types'

/**
 * Встреча в чат ИИ (ADR 0258), как карточка трекера и уведомление: чипом в новый чат выбранного
 * провайдера - отправляет человек - и ссылкой в буфер. Календарь ничей, поэтому чат начинается в
 * активном проекте.
 */
export const useMeetingTools = ({ meeting, sources, clashing, onHanded }: MeetingToolsProps) => {
  const { t } = useTranslation()
  const { targets, hand } = useChatTargets()
  const copyChip = useChipLink()
  const { isCopied, copy } = useCopy()

  const startChat = (provider: ProviderId) => {
    if (!hand) return

    // Карточка закрывается раньше передачи: закрываясь, она возвращает фокус сетке, а он нужен полю чата.
    onHanded()
    hand(provider, meetingChip(meeting, sources, clashing))
  }

  const copyLink = () =>
    copy(
      copyChip(meetingChip(meeting, sources, clashing), meetingLink(meeting.key), {
        copied: t('calendar.chat.linkCopied'),
        notCopied: t('calendar.chat.linkNotCopied'),
      }),
    )

  return { targets, canStart: hand !== null, startChat, isCopied, copyLink }
}
