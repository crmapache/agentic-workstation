/**
 * Файлы, которые ИИ прикладывает людям, в проекте с замком (ADR 0302): приложить можно только копию
 * с полки проекта, которую проверил другой ИИ и увидел человек. Здесь - то, чем об этом говорят
 * главный процесс и окно.
 */

/**
 * Чем кончилась проверка: ready - можно прикладывать, refused - проверяющий нашёл не то,
 * unchecked - проверить не вышло (провайдер служебного ИИ не ответил).
 */
export type AttachmentStatus = 'ready' | 'refused' | 'unchecked'

/** Файл на полке глазами окна: карточка в ленте разговора. */
export type AttachmentCard = {
  id: string
  name: string
  bytes: number
  /** Что это за файл и кому он - словами ИИ, который его прикладывает. */
  what: string
  recipient: string
  status: AttachmentStatus
  /** Слова проверяющего: что в файле на самом деле, а в отказе - что не так. */
  verdict: string
  /** Проверяющий файл не пропустил, а человек разрешил. */
  isAllowedByPerson: boolean
  /** Первая страница или сама картинка адресом data:; показать нечего - ''. */
  preview: string
}

/** Проекты, откуда уходят только проверенные файлы, - путями папок. */
export type AttachmentGuardState = { projects: string[] }

/** Ссылка на файл полки: по ней лента узнаёт карточку, а инструменты - какой файл приложить. */
export const attachmentLink = (id: string): string => `aw://attachment/${id}`

const LINK = /aw:\/\/attachment\/([\w-]+)/

/** id файла из ссылки в тексте; ссылки нет - null. */
export const attachmentIdIn = (text: string): string | null => LINK.exec(text)?.[1] ?? null
