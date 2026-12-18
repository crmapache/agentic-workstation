import { useTasksFilter } from '../tasks.store'
import { isoDayOf } from '../../../lib/days.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useTrackerTasks } from '../../../state/planning.queries'
import { useInventory } from '../../../state/remote.queries'
import { bucketsOf, projectChipsOf } from './TasksScreen.utils'

/** Сегодня сдвигается раз в минуту: полночь переносит задачи из «завтра» в «сегодня». */
const TICK_MS = 60_000

/**
 * Открытые задачи всех досок машины по срокам (ADR 0232): фильтр по проекту - на машину, проект
 * без задач из фильтра выпал - показываются все. Нажатие - карточка в доске своего проекта.
 */
export const useTasksScreen = (route: RouteOf<'tasks'>) => {
  const { agentId } = route
  const today = isoDayOf(useNow(TICK_MS))
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const tasks = useTrackerTasks(agentId)
  const picked = useTasksFilter((state) => state.byMachine[agentId] ?? null)
  const pick = useTasksFilter((state) => state.pick)
  const all = tasks.data?.tasks ?? []
  const chips = projectChipsOf(all, inventory?.projects ?? [])
  const filter = chips.some((chip) => chip.projectKey === picked) ? picked : null
  const shown = filter ? all.filter((task) => task.projectKey === filter) : all

  return {
    agentId,
    today,
    tasks,
    chips,
    filter,
    total: all.length,
    groups: bucketsOf(shown, today),
    machine: inventory?.machine.label,
    supported: inventory ? inventory.planning !== undefined : true,
    nameOf: (projectKey: string) =>
      chips.find((chip) => chip.projectKey === projectKey)?.name ?? projectKey,
    handlePick: (projectKey: string | null) => pick(agentId, projectKey),
    handleOpen: (projectKey: string, cardId: string) =>
      navigate({ name: 'card', agentId, projectKey, cardId }),
  }
}
