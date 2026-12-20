import { useTranslation } from 'react-i18next'

import type { InboxItem } from '@shared/inbox'
import { noticeChip, noticeLink } from '@shared/notice-link'
import type { ProviderId } from '@shared/providers'

import { useInboxActions } from '../inbox.actions'
import { useCopy } from '../../../lib/clipboard.hooks'
import { useChatTargets } from '../../../state/chat-targets.hooks'
import { useChipLink } from '../../../state/chip-link.hooks'
import { useProjectOwner } from '../../../state/project-owner.hooks'
import { useTaskRunStore } from '../../../state/task-run.store'

/**
 * Уведомление в чат ИИ (ADR 0256), как карточка трекера: чипом в новый чат выбранного провайдера в
 * проекте уведомления - отправляет человек - и ссылкой в буфер. Ни то ни другое уведомление не
 * закрывает; начатый по нему чат отмечает его прочитанным, копия ссылки - нет.
 */
export const useNoticeTools = (item: InboxItem) => {
  const { t } = useTranslation()
  const { markRead, openProject } = useInboxActions()
  const { targets, hand } = useChatTargets(() => openProject(item.id))
  const owner = useProjectOwner(item.projectPath)
  const copyChip = useChipLink()
  // Итог в углу окна не виден из окна прогона - нажатие подтверждает и сама кнопка.
  const { isCopied, copy } = useCopy()

  const chipNow = () =>
    noticeChip(item, owner ? { name: owner.name, path: item.projectPath } : null)

  const startChat = (provider: ProviderId) => {
    if (!hand) return

    hand(provider, chipNow())
    // Окно прогона стоит поверх всего окна IDE и закрыло бы поле чата.
    useTaskRunStore.getState().close()
    if (item.readAt === 0) void markRead([item.id])
  }

  const copyLink = () =>
    copy(
      copyChip(chipNow(), noticeLink(item.id), {
        copied: t('inbox.link.copied'),
        notCopied: t('inbox.link.notCopied'),
      }),
    )

  return { targets, canStart: hand !== null, startChat, isCopied, copyLink }
}
