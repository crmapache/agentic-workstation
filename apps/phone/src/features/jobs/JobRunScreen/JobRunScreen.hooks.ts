import { useState } from 'react'

import type { OutgoingMessage } from '../../../lib/attachments'
import { useNow } from '../../../lib/now.hooks'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter, navigateFromHere } from '../../../lib/router.store'
import { useCommand } from '../../../state/commands.hooks'
import { useJobRun } from '../../../state/jobs.queries'
import { useInventory } from '../../../state/remote.queries'

/** Подписи сроков стареют: сегодняшнее время завтра пишется с датой. */
const TICK_MS = 60_000

/**
 * Прогон задания (ADR 0259): прогон - командой по номеру перемены заданий, кнопки - командами IDE.
 * «Открыть в чате» открывает вкладку в IDE и ведёт в её разговор на телефоне; Run again - новым
 * прогоном того же задания, как кнопка уведомления о сбое.
 */
export const useJobRunScreen = (route: RouteOf<'jobRun'>) => {
  const { agentId, projectKey, runId } = route
  const navigate = useRouter((state) => state.navigate)
  const inventory = useInventory(agentId).data
  const run = useJobRun(agentId, runId)
  const stop = useCommand(agentId, 'tasks.stop')
  const tell = useCommand(agentId, 'tasks.tell')
  const resume = useCommand(agentId, 'tasks.resume')
  const again = useCommand(agentId, 'tasks.again')
  const wake = useCommand(agentId, 'tasks.wake')
  const openChat = useCommand(agentId, 'tasks.openChat')
  const [isStopping, setIsStopping] = useState(false)

  const handleOpenChat = async () => {
    const go = navigateFromHere()
    const opened = await openChat.mutateAsync({ runId }).catch(() => null)

    if (opened) go({ name: 'conversation', agentId, ...opened })
  }

  return {
    run,
    now: useNow(TICK_MS),
    offset: inventory ? inventory.at - inventory.receivedAt : 0,
    busy:
      stop.isPending || resume.isPending || again.isPending || wake.isPending || openChat.isPending,
    isStopping,
    askStop: () => setIsStopping(true),
    closeStop: () => setIsStopping(false),
    handleStop: () => stop.mutate({ runId }),
    handleResume: () => resume.mutate({ runId }),
    handleAgain: () => again.mutate({ runId }),
    handleWake: () => wake.mutate({ runId }),
    handleOpenChat: () => void handleOpenChat(),
    handleOpenLog: () => navigate({ name: 'jobLog', agentId, projectKey, runId }),
    handleOpenQuestion: (itemId: string) => navigate({ name: 'notice', agentId, itemId }),
    handleTell: async (message: OutgoingMessage): Promise<boolean> =>
      await tell
        .mutateAsync({ runId, text: message.text })
        .then(() => true)
        .catch(() => false),
  }
}

export type JobRunScreenState = ReturnType<typeof useJobRunScreen>
