import type { AttachmentCard } from '@shared/attachments'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/** Проекты, откуда ИИ прикладывает людям только проверенные файлы (ADR 0302), - путями папок. */
export const useAttachmentGuard = (): readonly string[] =>
  useQuery({
    queryKey: QUERY_KEYS.attachmentGuard,
    queryFn: () => invoke('attachments:guard'),
    staleTime: Infinity,
  }).data?.projects ?? []

/** Закрыть проект или снять замок; новое состояние приходит событием. */
export const setAttachmentGuard = (projectPath: string, on: boolean) =>
  invoke('attachments:setGuard', { projectPath, on })

/**
 * Файл на полке для карточки в ленте: null - копию уже убрали, undefined - ещё не прочитан. Каждая
 * проверка меняет его только сама, а человек - кнопкой карточки, поэтому перечитывать нечего.
 */
export const useAttachmentCard = (id: string): AttachmentCard | null | undefined =>
  useQuery({
    queryKey: QUERY_KEYS.attachmentCard(id),
    queryFn: () => invoke('attachments:card', { id }),
    staleTime: Infinity,
  }).data

/** Разрешить файл, который проверяющий не пропустил. */
export const useAllowAttachment = (id: string) => {
  const queryClient = useQueryClient()

  return async () => {
    queryClient.setQueryData(
      QUERY_KEYS.attachmentCard(id),
      await invoke('attachments:allow', { id }),
    )
  }
}

export const openAttachment = (id: string) => invoke('attachments:open', { id })

/** Подписка, одна на окно: замок поставили или сняли. */
export const useAttachmentEvents = () => {
  const queryClient = useQueryClient()

  useIpcEvent('attachments:guardChanged', (state) => {
    queryClient.setQueryData(QUERY_KEYS.attachmentGuard, state)
  })
}
