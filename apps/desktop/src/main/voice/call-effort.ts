import type { EffortLevel } from '@shared/conversation'
import { ALL_EFFORT_LEVELS } from '@shared/conversation'
import { providerEfforts } from '@shared/providers'
import type { WalkthroughEffort } from '@shared/voice'

import type { ConversationsPort } from '../remote/bridge/bridge-ports'

/**
 * Уровень, который понимает модель разговора: просимый, а нет его - ближайший слабее, потом
 * сильнее. Модель без уровней (не думает вовсе) - null: менять нечего.
 */
export const effortFor = (
  wanted: EffortLevel,
  supported: readonly EffortLevel[],
): EffortLevel | null => {
  if (supported.includes(wanted)) return wanted

  const rank = ALL_EFFORT_LEVELS.indexOf(wanted)
  const byDistance = [...supported].sort((left, right) => {
    const distance = (level: EffortLevel) => {
      const shift = ALL_EFFORT_LEVELS.indexOf(level) - rank

      // При равном удалении слабее - лучше: показу важнее отклик, чем глубина.
      return shift < 0 ? -shift - 0.5 : shift
    }

    return distance(left) - distance(right)
  })

  return byDistance[0] ?? null
}

/**
 * Поставить разговору уровень рассуждений на время показа (ADR 0138) и вернуть, как вернуть
 * прежний. Возврат - только если уровень за звонок не меняли: выбор человека посреди показа
 * важнее настройки. «Как в разговоре», разговора нет или уровень уже тот - ничего не трогать. Сбой
 * панели звонок не роняет: показ идёт и на прежнем уровне.
 */
export const lendEffort = (
  port: ConversationsPort,
  conversationId: string,
  wanted: WalkthroughEffort,
): (() => void) => {
  const nothing = () => undefined
  const effortNow = (): EffortLevel | null | undefined =>
    port.getState().conversations.find((one) => one.id === conversationId)?.effort
  const ask = (effort: EffortLevel | null) => {
    try {
      port.setOptions(conversationId, { effort })
    } catch (error) {
      console.warn('Voice: the walkthrough reasoning level was not set', error)
    }
  }

  try {
    const before = port.getState().conversations.find((one) => one.id === conversationId)

    if (wanted === 'chat' || !before) return nothing

    // Уровень - значением сразу: объект разговора панель может поменять на месте.
    const previous = before.effort
    const level = effortFor(wanted, providerEfforts(port.info(), before.model ?? ''))

    if (!level || level === previous) return nothing

    ask(level)

    return () => {
      if (effortNow() === level) ask(previous)
    }
  } catch (error) {
    console.warn('Voice: the walkthrough reasoning level was not read', error)

    return nothing
  }
}
