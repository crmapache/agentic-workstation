import { z } from 'zod'

import { ID, PROJECT_KEY } from './command-fields'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Самый длинный период календаря за одну просьбу. Телефон листает неделями; месяц - потолок, чтобы
 * ответ с гостями и ссылками встреч влез в кадр.
 */
export const CALENDAR_SPAN_MAX_MS = 31 * DAY_MS

/** Период календаря [from, to), мс UTC: не пустой и не длиннее потолка. */
const PERIOD = z
  .object({ from: z.int().min(0), to: z.int().min(0) })
  .refine(({ from, to }) => to > from && to - from <= CALENDAR_SPAN_MAX_MS, 'bad period')

/**
 * Календарь и трекер на телефоне (ADR 0232) - только чтение: что IDE показывает в видах Calendar и
 * Tracker. Правок доски, ответов на приглашения и отметок «сделано» с телефона нет.
 *
 * - calendar.events - встречи всех видимых источников за период с накладками, как сетка окна;
 *   заодно IDE освежает давно прочитанные прямые источники, как при открытии вида (`viewed`).
 * - calendar.sync - то же, что Sync в шапке вида: прочитать источники заново, и ИИ-источники тоже.
 * - tracker.board - доска проекта IDE. Доски нет - пустая: чтение с телефона доску не заводит.
 * - tracker.card - карточка целиком: описание, кого ждёт и кого держит, сценарий и последние
 *   комментарии с миниатюрами картинок, что уже лежат на машине (ADR 0236).
 * - tracker.numbers - номера карточек доски проекта: по ним «#702» в разговоре становится ссылкой на
 *   карточку (ADR 0313).
 * - tracker.tasks - открытые задачи всех досок машины: телефон раскладывает их по срокам.
 */
export const PLANNING_ARGS = {
  'calendar.events': PERIOD,
  'calendar.sync': z.object({}),
  'tracker.board': z.object({ projectKey: PROJECT_KEY }),
  'tracker.card': z.object({ projectKey: PROJECT_KEY, cardId: ID }),
  'tracker.numbers': z.object({ projectKey: PROJECT_KEY }),
  'tracker.tasks': z.object({}),
} as const

/**
 * Листание недель - десятки просьб в минуту; синк - ИИ в браузере Mac и его токены, поэтому
 * редко, как кнопкой окна.
 */
export const PLANNING_LIMITS: Readonly<Record<keyof typeof PLANNING_ARGS, number>> = {
  'calendar.events': 60,
  'calendar.sync': 3,
  'tracker.board': 30,
  'tracker.card': 60,
  'tracker.numbers': 30,
  'tracker.tasks': 30,
}
