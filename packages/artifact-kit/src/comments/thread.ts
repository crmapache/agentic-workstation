/**
 * Место комментария: цитата с соседними словами или имя блока, а не номер - вставили абзац выше, и
 * ветка не переехала.
 */
export interface QuotePlace {
  quote: string
  before?: string | undefined
  after?: string | undefined
}
export type Place = QuotePlace | { block: string }

export const NAME_MAX = 40
export const TEXT_MAX = 2000

export interface Message {
  id: string
  /** `owner` - автор страницы, у гостя - метка его браузера: имена совпадают и меняются. */
  uid: string
  by: string
  /**
   * Слова автора написал его ИИ (ADR 0291): какой - `claude`, `codex`, а имя уже стоит в `by`. Метка
   * при этом авторская: ответ агента - сторона автора, и распоряжается им автор.
   */
  ai?: string | undefined
  time: number
  text: string
  /** Удалённое: место в ветке остаётся, слов нет. */
  gone?: boolean | undefined
}

export interface Thread {
  id: string
  at: Place
  resolved?: boolean | undefined
  /** Видна только автору: заметки к странице, которой ни с кем не делились. */
  mine?: boolean | undefined
  messages: Message[]
}

export const OWNER = 'owner'

/** Чьи это слова. Гостю признак ИИ не верится: его ставит только сторона автора. */
export type Side = 'author' | 'ai' | 'guest'
export const sideOf = ({ uid, ai }: Pick<Message, 'uid' | 'ai'>): Side => {
  if (uid !== OWNER) return 'guest'

  return ai ? 'ai' : 'author'
}
export const isQuote = (at: Place): at is QuotePlace => 'quote' in at
export const spotName = (at: Place) => (isQuote(at) ? at.quote : at.block.replace(/#\d+$/, ''))

/** Кто смотрит страницу и куда уходят его слова. Своё у IDE и у публичной страницы. */
export interface CommentsHost {
  me: { uid: string; name: string }
  threads: Thread[]
  /** Новые слова пришли сами: другой гость, вторая вкладка, агент. */
  onThreads(listener: (threads: Thread[]) => void): void
  /** Отказ - исключение: слой вернёт набранное в поле и скажет, что не отправилось. */
  add(thread: { id: string; at: Place; message: Message }): Promise<void>
  reply(threadId: string, message: Message): Promise<void>
  resolve(threadId: string, isResolved: boolean): Promise<void>
  removeMessage(threadId: string, messageId: string): Promise<void>
  removeThread(threadId: string): Promise<void>
  /** Гость назвался; у автора имя своё. */
  rename?(name: string): void
  /** Отдать ветки в чат с агентом - только в IDE. */
  toChat?(threadIds: string[]): void
  /** Автор открыл комментарии: новое прочитано. */
  seen?(): void
}
