import { useState, useEffect } from 'react'

import { isOpen } from '../notices.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useCommand } from '../../../state/commands.hooks'
import { useInbox } from '../../../state/inbox.queries'
import { useInventory } from '../../../state/remote.queries'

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
  const item = inbox.data?.items.find((one) => one.id === itemId)
  const read = useCommand(agentId, 'inbox.read', { quiet: true })
  const [words, setWords] = useState('')
  const unread = item !== undefined && isOpen(item) && item.readAt === 0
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
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
  }
}
