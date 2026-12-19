import { z } from 'zod'

import { ID, TEXT } from './command-fields'

/** Сколько уведомлений телефон отмечает прочитанными за раз: экран показывает одно. */
export const INBOX_READ_MAX = 50

/**
 * Уведомления IDE на телефоне (ADR 0245): лента и те кнопки, которым не нужен стол.
 *
 * - inbox.list - открытые и недавно закрытые уведомления машины, новые первыми. Запланированное
 *   напоминание до своего срока не едет: его ещё нет и в ленте окна.
 * - inbox.act - нажать кнопку так же, как окно (InboxService.act): reply - слова в разговор,
 *   приславший уведомление, run - задание со словами человека или карточка в очередь, dismiss.
 *   Прочие кнопки (ответ прогону задания, открыть файл машины, показать прогон) - только за столом:
 *   IDE их отказывает. Открыть карточку или адрес https телефон умеет сам, без нажатия в IDE.
 * - inbox.dismiss - закрыть уведомление, как крестик окна.
 * - inbox.read - уведомление показано на телефоне целиком: прочитано, как раскрытое на виде окна.
 */
export const INBOX_ARGS = {
  'inbox.list': z.object({}),
  'inbox.act': z.object({ itemId: ID, actionId: ID, text: TEXT.default('') }),
  'inbox.dismiss': z.object({ itemId: ID }),
  'inbox.read': z.object({ itemIds: z.array(ID).min(1).max(INBOX_READ_MAX) }),
} as const

/**
 * Список перечитывается на каждую перемену ленты (ход запуска кнопки run - тоже перемена); кнопки
 * нажимает палец - пара десятков в минуту с запасом.
 */
export const INBOX_LIMITS: Readonly<Record<keyof typeof INBOX_ARGS, number>> = {
  'inbox.list': 60,
  'inbox.act': 20,
  'inbox.dismiss': 30,
  'inbox.read': 60,
}
