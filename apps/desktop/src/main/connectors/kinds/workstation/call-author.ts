import type { TrackerAuthor } from '@shared/tracker-comments'

import type { NativeCall } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { callerOf } from './workstation-args'

/**
 * Кто из агентов пишет в трекер (ADR 0237): провайдер разговора, который зовёт инструмент, и
 * откуда он - вкладка панели (её имя), прогон задания по расписанию (имя задания) или шаг сценария
 * в очереди (имя сценария). Человек потом видит в логе карточки, какая работа оставила запись, а
 * агент проекта - чьё ожидание он закрывает. Разговор не нашёлся нигде - просто ИИ.
 */
export const callAuthor = async (
  ports: WorkstationPorts,
  call: NativeCall,
): Promise<TrackerAuthor> => {
  const id = callerOf(call)

  if (!id) return { kind: 'ai', provider: 'ai', via: null }

  for (const panel of ports.panels()) {
    const chat = panel.getState().conversations.find((one) => one.id === id)

    if (chat) {
      return { kind: 'ai', provider: panel.provider, via: { kind: 'chat', id, title: chat.title } }
    }
  }

  const run = ports.tasks.view().runs.find((one) => one.sessionId === id)

  if (run) {
    return {
      kind: 'ai',
      provider: run.provider,
      via: { kind: 'task', id: run.taskId, title: run.taskName },
    }
  }

  // Шаги сценария - разговоры внутри прогона: ищутся по идущим прогонам, их обычно один-два.
  for (const live of ports.scenarios.queuesView().live) {
    const scenario = await ports.scenarios.run(live.projectPath, live.id).catch(() => null)

    if (scenario?.steps.some((step) => step.conversationId === id)) {
      return {
        kind: 'ai',
        provider: scenario.provider,
        via: { kind: 'scenario', id: scenario.id, title: scenario.scenarioName },
      }
    }
  }

  return { kind: 'ai', provider: 'ai', via: null }
}
