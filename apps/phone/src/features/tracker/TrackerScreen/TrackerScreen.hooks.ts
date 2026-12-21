import { useRef, useState, useLayoutEffect } from 'react'

import { useTrackerPick } from '../tracker.store'
import { isoDayOf } from '../../../lib/days.utils'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useDesk } from '../../../state/desk.queries'
import { useTrackerBoard } from '../../../state/planning.queries'
import { useInventory } from '../../../state/remote.queries'
import { pickFlow, todayGroupOf } from './TrackerScreen.utils'

/** Сегодня сдвигается раз в минуту: колонка «сегодня» и тон сроков идут с часами. */
const TICK_MS = 60_000

/**
 * Доска проекта IDE на телефоне (ADR 0232): поток - выбранный или с сегодняшней колонкой, его
 * колонки разделами сверху вниз. Нажатие на карточку - её экран.
 */
export const useTrackerScreen = (route: RouteOf<'tracker'>) => {
  const { agentId, projectKey } = route
  const today = isoDayOf(useNow(TICK_MS))
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const board = useTrackerBoard(agentId, projectKey)
  const picked = useTrackerPick((state) => state.flows[projectKey])
  const pick = useTrackerPick((state) => state.pick)
  const data = board.data
  const current = data ? pickFlow(data, today, picked) : null
  const bodyRef = useRef<HTMLDivElement>(null)
  const scrolled = useRef<string | null>(null)
  const flowId = current?.flow.id ?? null
  const editable = useDesk(agentId) !== null
  // Колонка, которую отправляют в очередь (ADR 0259); null - диалог закрыт.
  const [sending, setSending] = useState<string | null>(null)

  // Поток недели - семь колонок: открыть его на сегодняшней, а не на понедельнике. Раз на поток -
  // дальше человек листает сам.
  useLayoutEffect(() => {
    const body = bodyRef.current

    if (!body || !flowId || scrolled.current === flowId) return

    scrolled.current = flowId

    const todayGroup = body.querySelector<HTMLElement>('[data-today]')

    // Колонка встаёт под верхнее поле тела, как первая: край прошлой колонки над ней не торчит.
    const padding = Number.parseFloat(getComputedStyle(body).paddingTop) || 0

    body.scrollTop = todayGroup ? todayGroup.offsetTop - body.offsetTop - padding : 0
  }, [flowId])

  return {
    bodyRef,
    todayGroup: current ? todayGroupOf(current.flow, today) : null,
    agentId,
    today,
    board,
    current,
    project: inventory?.projects.find((one) => one.key === projectKey),
    supported: inventory ? inventory.planning !== undefined : true,
    handlePick: (flowId: string) => pick(projectKey, flowId),
    handleOpen: (cardId: string) => navigate({ name: 'card', agentId, projectKey, cardId }),
    sending,
    handleNew: editable
      ? (groupId: string) => navigate({ name: 'cardNew', agentId, projectKey, groupId })
      : undefined,
    handleSend: editable ? setSending : undefined,
    closeSend: () => setSending(null),
  }
}
