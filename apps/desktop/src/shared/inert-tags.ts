/**
 * Чужой текст внутри рамки для модели (вывод проверки, уведомление с цитатой письма) - без тегов,
 * которыми IDE подписывает, чьи это слова: закрывающий тег посреди письма кончил бы рамку раньше
 * времени, а поддельный блок «слов человека» за ним выглядел бы его одобрением (ADR 0240, 0243).
 * Погашенный тег остаётся виден: «<person-words-quoted>». Повторный проход ничего не меняет.
 */
export const inertTags = (text: string, tags: readonly string[]): string =>
  text.replace(new RegExp(`<(\\/?)(${tags.join('|')})(?![\\w-])`, 'gi'), '<$1$2-quoted')

/**
 * Теги, которыми IDE и CLI подписывают, чьи слова внутри. В уведомлении бывает письмо чужого
 * человека, во встрече - название и место из чужого приглашения, и такой тег в них - подделка или
 * случайность: гасится. Служебные вставки (`system-reminder`, `task-notification`) лента ещё и
 * вырезает - вместе с остатком чипа.
 */
const FRAME_TAGS = [
  'artifact',
  'ide-notification',
  'tracker-card',
  'tracker-group',
  'calendar-overlap',
  'calendar-meeting',
  'person-words',
  'agent-words',
  'check-output',
  'system-reminder',
  'task-notification',
  'command-name',
  'command-message',
]

/** Чужой текст внутри чипа (ADR 0256, 0258): рамки погашены. */
export const quietText = (text: string): string => inertTags(text, FRAME_TAGS).trim()

/** Строка факта: перевод строки внутри заголовка или подписи подделал бы соседнюю строку. */
export const quietLine = (text: string): string => quietText(text.replace(/\s+/g, ' '))
