import { z } from 'zod'

import { ID, TEXT } from './command-fields'

/** Ответ на вопросы AskUserQuestion: текст вопроса - выбранные подписи через запятую или свои слова. */
const ANSWERS = z.record(z.string().max(2000), z.string().max(10_000))

/** Напоминание себе: заголовок и подробность - как форма окна. */
export const REMINDER_TITLE_MAX = 200
export const REMINDER_BODY_MAX = 4_000

/** Сколько уведомлений телефон отмечает прочитанными за раз: экран показывает одно. */
export const INBOX_READ_MAX = 50

/**
 * Уведомления IDE на телефоне (ADR 0245): лента и те кнопки, которым не нужен стол.
 *
 * - inbox.list - открытые и недавно закрытые уведомления машины, новые первыми. Запланированное
 *   напоминание до своего срока не едет: его ещё нет и в ленте окна.
 * - inbox.act - нажать кнопку так же, как окно (InboxService.act): reply - слова в разговор,
 *   приславший уведомление, run - задание со словами человека или карточка в очередь, allow и
 *   deny - ответ на разрешение (ADR 0257), approve, revise и answer - план и вопросы прогона,
 *   runAgain, resume, syncCalendar (ADR 0259), dismiss. Открыть файл машины - только за столом: IDE
 *   отказывает и говорит это заранее (InboxActionWire.atPhone). Карточку, адрес https, прогон,
 *   календарь и запись хранилища телефон открывает сам, без нажатия.
 * - inbox.remind - напоминание себе на время (мс), как кнопка Remind окна.
 * - inbox.clearDone - убрать закрытые из ленты.
 * - inbox.tidy - уборка ленты ИИ (ADR 0290): прошедшее и решённое уходит в закрытые, важное остаётся.
 *   Идёт в IDE в фоне, ход и итог - в ленте (InboxListWire.tidy). inbox.dropTidy - отменить идущую
 *   или убрать итог, inbox.undoTidy - вернуть всё, что она закрыла, inbox.putBack - одно.
 * - inbox.dismiss - закрыть уведомление, как крестик окна.
 * - inbox.rate - палец вверх или вниз (ADR 0308), как в окне; null - снять. Оценивается показанное,
 *   открытое и закрытое.
 * - inbox.read - уведомление показано на телефоне целиком: прочитано, как раскрытое на виде окна.
 */
export const INBOX_ARGS = {
  'inbox.list': z.object({}),
  'inbox.act': z.object({
    itemId: ID,
    actionId: ID,
    text: TEXT.default(''),
    answers: ANSWERS.optional(),
  }),
  'inbox.dismiss': z.object({ itemId: ID }),
  'inbox.rate': z.object({ itemId: ID, rating: z.enum(['up', 'down']).nullable() }),
  'inbox.read': z.object({ itemIds: z.array(ID).min(1).max(INBOX_READ_MAX) }),
  'inbox.remind': z.object({
    title: z.string().trim().min(1).max(REMINDER_TITLE_MAX),
    body: z.string().max(REMINDER_BODY_MAX),
    deliverAt: z.int().min(0),
  }),
  'inbox.clearDone': z.object({}),
  'inbox.tidy': z.object({}),
  'inbox.dropTidy': z.object({}),
  'inbox.undoTidy': z.object({}),
  'inbox.putBack': z.object({ itemId: ID }),
} as const

/**
 * Список перечитывается на каждую перемену ленты (ход запуска кнопки run - тоже перемена); кнопки
 * нажимает палец - пара десятков в минуту с запасом.
 */
export const INBOX_LIMITS: Readonly<Record<keyof typeof INBOX_ARGS, number>> = {
  'inbox.list': 60,
  'inbox.act': 20,
  'inbox.dismiss': 30,
  'inbox.rate': 30,
  'inbox.read': 60,
  'inbox.remind': 10,
  'inbox.clearDone': 10,
  // Уборка - вопрос модели: чужими руками лимит провайдера ею не сжечь.
  'inbox.tidy': 5,
  'inbox.dropTidy': 10,
  'inbox.undoTidy': 10,
  'inbox.putBack': 30,
}
