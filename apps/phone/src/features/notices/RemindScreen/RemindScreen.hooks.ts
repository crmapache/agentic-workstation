import { useState } from 'react'

import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { navigateFromHere } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useInventory } from '../../../state/remote.queries'
import { fieldsOf, momentOf, defaultMoment } from './RemindScreen.utils'

/**
 * Напоминание себе (ADR 0259) - как кнопка Remind окна: заголовок, подробность, когда. Момент - по
 * часам телефона, в IDE уходит с поправкой на её часы. Поставили - назад к ленте: там оно в разделе
 * Scheduled.
 */
export const useRemindScreen = (route: RouteOf<'remind'>) => {
  const { agentId } = route
  const inventory = useInventory(agentId).data
  const remind = useCommand(agentId, 'inbox.remind')
  const [fields, setFields] = useState(() => ({
    title: '',
    body: '',
    ...fieldsOf(defaultMoment(Date.now())),
  }))
  const moment = momentOf(fields.date, fields.time)
  // Часы экрана, а не Date.now() в отрисовке: «уже прошло» сверяется раз в полминуты.
  const now = useNow(30_000)
  const isPast = moment !== null && moment <= now

  const update = (patch: Partial<typeof fields>) =>
    setFields((current) => ({ ...current, ...patch }))

  const handleSubmit = async () => {
    if (moment === null || isPast || !fields.title.trim()) return

    const go = navigateFromHere()
    const offset = inventory ? inventory.at - inventory.receivedAt : 0
    const done = await remind
      .mutateAsync({ title: fields.title.trim(), body: fields.body, deliverAt: moment + offset })
      .then(() => true)
      .catch(() => false)

    if (done) go({ name: 'notices', agentId }, { replace: true })
  }

  return {
    fields,
    update,
    isPast,
    canSubmit: moment !== null && !isPast && fields.title.trim() !== '' && !remind.isPending,
    handleSubmit: () => void handleSubmit(),
  }
}
