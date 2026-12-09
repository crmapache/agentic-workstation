import type { CapsuleView } from '@shared/computer'
import type { VoiceCallEnd, VoiceCallView } from '@shared/voice'

import type { DeskView } from './computer-desk'

/**
 * Что показывает капсула (ADR 0057, 0150): стол Computer Use и звонок с компьютера. Звонок в
 * разговоре, который держит компьютер (или компьютер свободен), даёт капсуле свои кнопки - паузу
 * звонка и микрофон - и свою паузу. В звонке с экраном капсула стоит и без работы ИИ, пока на
 * экране пульт звонка (withRemote): пауза и микрофон нужны и тогда. Компьютер держит другой
 * разговор - капсула его, как без звонка. Звонок с телефона кнопок не даёт: у него своя пауза.
 */
export const capsuleOf = (
  desk: { view: DeskView | null; holding: string | null },
  call: VoiceCallView | null,
  withRemote: boolean,
): CapsuleView | null => {
  const isCalls =
    call !== null &&
    call.origin === 'desktop' &&
    (desk.holding === null || desk.holding === call.conversationId)

  if (!isCalls) return desk.view && { ...desk.view, call: null }
  if (!desk.view && !withRemote) return null

  const isPaused = call.state === 'paused'

  return {
    state: isPaused ? 'paused' : (desk.view?.state ?? 'ready'),
    activity: isPaused ? null : (desk.view?.activity ?? null),
    // Вопрос к человеку виден и на паузе звонка: ответить можно, не продолжая звонок (ADR 0159).
    ask: desk.view?.ask ?? null,
    call: { state: call.state, muted: call.muted },
    ...(desk.view?.secret ? { secret: desk.view.secret } : {}),
  }
}

/**
 * Кончается ли с этим звонком работа ИИ на экране (ADR 0150). В звонке с компьютера трубка -
 * единственная остановка: человек положил трубку (или ушёл - звонок положил её по тишине), а шёл
 * показ или ИИ держал мышь - ход разговора и Computer Use останавливаются, как Stop в капсуле.
 * Сбой связи - не решение человека: работа идёт дальше, а капсула снова даёт Pause и Stop.
 * Звонок без показа и без мыши ИИ работу не трогает: она доделается.
 */
export const endsScreenWork = (
  call: VoiceCallView,
  reason: VoiceCallEnd,
  holding: string | null,
): boolean =>
  call.origin === 'desktop' &&
  (reason === 'hangup' || reason === 'silence') &&
  (call.screen === 'showing' || holding === call.conversationId)
