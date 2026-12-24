import { quietLine, quietText } from '@shared/inert-tags'

import { isQuote, spotName } from '@agentic-workstation/artifact-kit/comments/thread'
import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'

import { timeOf } from './workstation-args'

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
      from:
        message.uid === 'owner'
          ? `${quietLine(message.by)} (the user)`
          : `${quietLine(message.by)} (a guest)`,
      at: timeOf(message.time),
      text: quietText(message.text),
    })),
})
