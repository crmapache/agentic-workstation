import { quietLine, quietText } from '@shared/inert-tags'

import { sideOf, isQuote, spotName } from '@agentic-workstation/artifact-kit/comments/thread'
import type { Side, Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import { timeOf } from './workstation-args'

/** Кто говорит - словами для модели: ответ агента не просьба человека (ADR 0291). */
const SIDES: Record<Side, string> = {
  author: 'the user',
  ai: 'an AI agent, not the user',
  guest: 'a guest',
}

/**
 * Ветка для модели: где она, кто что сказал. Чужие слова подписаны чужими и без тегов, которыми IDE
 * отмечает слова человека (quietLine). Место тоже назвал гость: цитата может быть не со страницы.
 */
export const threadView = (thread: Thread) => ({
  thread_id: thread.id,
  about: {
    ...(isQuote(thread.at)
      ? { quote: quietLine(thread.at.quote) }
      : { block: quietLine(spotName(thread.at)) }),
    ...(!thread.mine && { chosen_by: 'a guest: may not be the words of the page' }),
  },
  resolved: thread.resolved ?? false,
  ...(thread.mine && { private: true }),
  messages: thread.messages
    .filter((message) => !message.gone)
    .map((message) => ({
      from: `${quietLine(message.by)} (${SIDES[sideOf(message)]})`,
      at: timeOf(message.time),
      text: quietText(message.text),
    })),
})
