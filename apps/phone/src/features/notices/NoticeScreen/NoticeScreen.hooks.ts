import { useState, useEffect } from 'react'

import { isOpen, askedQuestions } from '../notices.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useCommand } from '../../../state/commands.hooks'
import { useInbox } from '../../../state/inbox.queries'
import { useInventory } from '../../../state/remote.queries'
import { useQuestionAnswers } from '../../../shell/QuestionFields/QuestionFields.hooks'

/** Подпись времени стареет: сегодняшнее время завтра пишется с датой. */
const TICK_MS = 60_000

/**
 * Одно уведомление по адресу - из той же ленты, что вкладка (ADR 0245): своего запроса у него нет,
 * лента перечитывается по номеру версии и после нажатия покажет, чем оно закрылось и как идёт
 * запуск. Открытое на экране целиком - прочитано, как раскрытое на виде окна (ADR 0175): метка New
 * и число на вкладке гаснут.
 */
export const useNoticeScreen = (route: RouteOf<'notice'>) => {
  const { agentId, itemId } = route
  const inventory = useInventory(agentId).data
  const inbox = useInbox(agentId)
  // Запланированное напоминание открывается из своего раздела ленты (ADR 0259): его можно отменить.
  const item = [...(inbox.data?.items ?? []), ...(inbox.data?.scheduled ?? [])].find(
    (one) => one.id === itemId,
  )
  const answers = useQuestionAnswers(item ? askedQuestions(item) : [])
  const read = useCommand(agentId, 'inbox.read', { quiet: true })
  const [words, setWords] = useState('')
  const unread = item !== undefined && isOpen(item) && item.arrivedAt > 0 && item.readAt === 0
  const { mutate } = read

  useEffect(() => {
    if (unread) mutate({ itemIds: [itemId] })
  }, [unread, itemId, mutate])

  return {
    agentId,
    inbox,
    item,
    words,
    setWords,
    answers,
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
  }
}
