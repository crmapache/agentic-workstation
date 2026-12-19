import { sectionsOf } from '../notices.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useInbox } from '../../../state/inbox.queries'
import { useInventory } from '../../../state/remote.queries'

/** Подписи времени стареют: сегодняшнее время завтра пишется с датой. */
const TICK_MS = 60_000

/**
 * Лента уведомлений машины (ADR 0245): открытые и недавно закрытые, число ждущих - из списка машины,
 * как на вкладке. Нажатие - уведомление целиком своим экраном.
 */
export const useNoticesScreen = (route: RouteOf<'notices'>) => {
  const { agentId } = route
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const inbox = useInbox(agentId)

  return {
    agentId,
    inbox,
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
    waiting: inventory?.inbox?.count ?? 0,
    sections: sectionsOf(inbox.data?.items ?? []),
    machine: inventory?.machine.label,
    supported: inventory ? inventory.inbox !== undefined : true,
    handleOpen: (itemId: string) => navigate({ name: 'notice', agentId, itemId }),
  }
}
