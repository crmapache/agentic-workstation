import { sectionsOf } from '../notices.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useDesk } from '../../../state/desk.queries'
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
  const clearDone = useCommand(agentId, 'inbox.clearDone')
  // Напоминания и очистка - у IDE со вторым набором команд (ADR 0259); старая их не знает.
  const desk = useDesk(agentId)
  const tidyUp = useCommand(agentId, 'inbox.tidy')
  const dropTidy = useCommand(agentId, 'inbox.dropTidy')
  const undoTidy = useCommand(agentId, 'inbox.undoTidy')
  const sections = sectionsOf(inbox.data?.items ?? [])

  return {
    agentId,
    inbox,
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
    waiting: inventory?.inbox?.count ?? 0,
    sections,
    scheduled: inbox.data?.scheduled ?? [],
    canRemind: desk !== null,
    canClear: desk !== null && sections.closed.length > 0,
    clearing: clearDone.isPending,
    handleClear: () => clearDone.mutate({}),
    handleRemind: () => navigate({ name: 'remind', agentId }),
    // Уборка ИИ (ADR 0290) - у IDE, которая её знает: у старой поля нет, и кнопки нет.
    tidy: inbox.data?.tidy,
    tidying: tidyUp.isPending || dropTidy.isPending || undoTidy.isPending,
    handleTidy: () => tidyUp.mutate({}),
    handleDropTidy: () => dropTidy.mutate({}),
    handleUndoTidy: () => undoTidy.mutate({}),
    machine: inventory?.machine.label,
    supported: inventory ? inventory.inbox !== undefined : true,
    handleOpen: (itemId: string) => navigate({ name: 'notice', agentId, itemId }),
  }
}
