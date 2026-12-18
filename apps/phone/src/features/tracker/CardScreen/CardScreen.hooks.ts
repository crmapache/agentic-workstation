import { isoDayOf } from '../../../lib/days.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useTrackerCard } from '../../../state/planning.queries'
import { useInventory } from '../../../state/remote.queries'

/** Сегодня сдвигается раз в минуту: тон срока идёт с часами. */
const TICK_MS = 60_000

/**
 * Карточка целиком по адресу; кого ждёт и кто ждёт её - тоже карточки этой доски, их экран
 * открывается следующим шагом. Провайдеры машины - имена авторов-ИИ в логе карточки.
 */
export const useCardScreen = (route: RouteOf<'card'>) => {
  const { agentId, projectKey, cardId } = route
  const navigate = useRouter((state) => state.navigate)

  return {
    card: useTrackerCard(agentId, projectKey, cardId),
    providers: useInventory(agentId).data?.providers ?? [],
    today: isoDayOf(useNow(TICK_MS)),
    handleOpen: (other: string) => navigate({ name: 'card', agentId, projectKey, cardId: other }),
  }
}
