import type { FeedbackLink, FeedbackState, FeedbackSendRequest } from '@shared/claude-feedback'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { QUERY_KEYS } from '../../state/query-keys'

/**
 * Вложения отзыва - их держит главный процесс. Читаются при каждом открытии экрана: там
 * же главный процесс начинает узнавать версию CLI для отчёта.
 */
export const useFeedbackState = () =>
  useQuery({
    queryKey: QUERY_KEYS.claudeFeedback,
    queryFn: () => invoke('feedback:state'),
    staleTime: 0,
  })

/**
 * Действия экрана: приложить (системный диалог), убрать, отправить. Ответ каждого несёт
 * список вложений целиком - он ложится в кэш без второго запроса.
 */
export const useFeedbackActions = () => {
  const queryClient = useQueryClient()
  const put = (state: FeedbackState) => queryClient.setQueryData(QUERY_KEYS.claudeFeedback, state)

  const attach = useMutation({ mutationFn: () => invoke('feedback:attach'), onSuccess: put })
  const detach = useMutation({
    mutationFn: (id: string) => invoke('feedback:detach', { id }),
    onSuccess: put,
  })
  const send = useMutation({
    mutationFn: (request: FeedbackSendRequest) => invoke('feedback:send', request),
    onSuccess: (outcome) => put(outcome.state),
  })

  return { attach, detach, send }
}

/**
 * Отладочный отчёт целиком - строится заново при каждом открытии и не хранится: отчёт
 * десятиминутной давности выдавал бы себя за рассказ о том, что сломалось только что.
 */
export const useFeedbackReport = (conversationId: string | null) =>
  useQuery({
    queryKey: QUERY_KEYS.claudeFeedbackReport(conversationId),
    queryFn: () => invoke('feedback:report', { conversationId }),
    staleTime: 0,
    gcTime: 0,
  })

/** Страница сердечка или карточки автора в браузере - адрес знает главный процесс. */
export const openFeedbackLink = (link: FeedbackLink): void =>
  void invoke('feedback:openLink', { link })
