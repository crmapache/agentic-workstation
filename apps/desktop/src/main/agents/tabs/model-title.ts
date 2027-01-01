import { spokenText } from '@shared/message-markup'
import { isSlashCommand } from '@shared/slash-catalog'

import type { ConversationRuntime } from '../conversation/conversation-runtime'
import { rankOf, outranks } from './tab-names'

/** Короче - не о чем называть: «ок», «+», «дальше». */
const TITLE_MIN_CHARS = 10

/** Одна строка без лишних пробелов: так сравниваются догадка-имя и сообщение. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Имя вкладки от модели у провайдера, который сам разговор не называет (ADR 0249): Kimi - своим
 * инструментом имён, Codex - разовым вопросом своей модели. keep - записать вставшее имя у
 * провайдера, чтобы оно было и в его истории (у Codex - имя потока).
 */
export type TabTitles = {
  ask: (prompts: readonly string[], projectPath: string) => Promise<string | null>
  keep?: ((runtime: ConversationRuntime, title: string) => Promise<void>) | undefined
}

/** Разговоры, за чьим именем уже пошли: второй вопрос, пока не ответил первый, не нужен. */
const asking = new WeakSet<ConversationRuntime>()

/**
 * Что отдать модели за именем: имя-догадку вкладки (это начало первого сообщения разговора), если
 * оно не начало этого же сообщения, и само сообщение. Сообщение - словами человека, как и догадка
 * (spokenText): карточка трекера своим заголовком, а не тегом с описанием. Команда «/» и короткое
 * разговор не называют - ждём следующего. null - по этому сообщению не назвать.
 */
export const titlePrompts = (guess: string, text: string): string[] | null => {
  const said = flat(spokenText(text))

  if (isSlashCommand(said) || said.length < TITLE_MIN_CHARS) return null

  const seed = flat(guess).replace(/…$/, '')

  return seed && !said.startsWith(seed) ? [seed, said] : [said]
}

/**
 * Имя вкладки от модели - сразу после сообщения человека, а не по концу хода: ход бывает и в час
 * (у Claude так же, только его CLI отвечает сам - claude/conversation/session-title.ts).
 * Спрашиваем, пока у вкладки нет имени от модели или человека: не вышло - пробует следующее
 * сообщение. Имя, данное человеком, пока модель думала, модель не перебивает. Сообщение от агента
 * IDE (`workstation` и прочие) - такое же сообщение, его тоже называют; служебное (`auto`) зовущий
 * сюда не отдаёт.
 */
export const askTabTitle = (
  runtime: ConversationRuntime,
  titles: TabTitles,
  text: string,
): void => {
  if (asking.has(runtime) || rankOf(runtime.meta.titleSource) >= rankOf('llm')) return

  const prompts = titlePrompts(
    runtime.meta.titleSource === 'heuristic' ? runtime.meta.title : '',
    text,
  )

  if (!prompts) return

  asking.add(runtime)
  titles
    .ask(prompts, runtime.meta.projectPath)
    .then(async (name) => {
      if (!name || !outranks('llm', runtime.meta.titleSource)) return

      runtime.update({ title: name, titleSource: 'llm' })
      await titles.keep?.(runtime, name)
    })
    .catch((error: unknown) => console.warn('[tab-title] имя вкладки не получено:', error))
    .finally(() => asking.delete(runtime))
}
