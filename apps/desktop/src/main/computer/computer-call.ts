import type { CapsuleView, CapsuleOwner } from '@shared/computer'
import type { VoiceCallEnd, VoiceCallView } from '@shared/voice'

import type { DeskView, DeskOwner } from './computer-desk.types'

/**
 * Что показывает капсула (ADR 0057, 0150): стол Computer Use и звонок с компьютера. Звонок в
 * разговоре, который держит компьютер (или компьютер свободен), даёт капсуле свои кнопки - паузу
 * звонка и микрофон - и свою паузу. В звонке с экраном капсула стоит и без работы ИИ, пока на
 * экране пульт звонка (withRemote): пауза и микрофон нужны и тогда. Экран занял другой
 * разговор - капсула его, как без звонка; думает без экрана (ADR 0253) - капсула звонка. Звонок с
 * телефона кнопок не даёт: у него своя пауза.
 */
export const capsuleOf = (
  desk: { view: DeskView | null; holding: string | null },
  call: VoiceCallView | null,
  withRemote: boolean,
): Omit<CapsuleView, 'owner'> | null => {
  const isCalls =
    call !== null &&
    call.origin === 'desktop' &&
    (desk.view === null || desk.holding === call.conversationId)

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
    ...(desk.view?.permit ? { permit: desk.view.permit } : {}),
  }
}

/** Кто знает, чья работа: разговор звонка - по панелям, проект - по папке, как его вкладка. */
export type CapsuleOwners = {
  ofChat: (conversationId: string) => DeskOwner | null
  project: (projectPath: string) => CapsuleOwner['project']
}

/**
 * Чья работа в капсуле (ADR 0253): того, кто занял экран; экран свободен, и капсула стоит ради
 * звонка - разговора звонка. Вызов не из проекта - не сказать, null.
 */
export const capsuleOwnerOf = (
  desk: { view: DeskView | null; owner: DeskOwner | null },
  call: Pick<VoiceCallView, 'conversationId'> | null,
  owners: CapsuleOwners,
): CapsuleOwner | null => {
  const owner = desk.view ? desk.owner : call && owners.ofChat(call.conversationId)

  return owner?.projectPath
    ? { provider: owner.provider, project: owners.project(owner.projectPath) }
    : null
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
