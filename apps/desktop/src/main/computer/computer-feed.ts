import type { FeedPatch } from '@shared/conversation-feed'

import { latestSaying } from '../claude/feed/latest-saying'
import { latestStep } from '../claude/feed/latest-step'
import type { ComputerRuntime } from './computer-runtime'

/** Что капсуле и экрану Computer Use видно в ленте разговора любого провайдера. */
export const tellComputer = (
  computer: Pick<ComputerRuntime, 'heard' | 'stepped'>,
  patch: FeedPatch,
): void => {
  // Последняя фраза разговора - капсуле: пока модель думает между шагами, человек видит, о чём
  // (ADR 0057).
  const saying = latestSaying(patch)

  if (saying) computer.heard(patch.conversationId, saying)

  // Модель взялась за следующий шаг: экран ей ещё нужен или уже нет (ADR 0253).
  const step = latestStep(patch)

  if (step) computer.stepped(patch.conversationId, step)
}
