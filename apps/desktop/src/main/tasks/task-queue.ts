import { isRecord } from '@shared/records'
import type { TaskTrigger } from '@shared/tasks'

import type { WordsFrom } from './task-briefing'
import { text, number } from './task-parse-values'

/**
 * Очередь запусков задания (ADR 0243): что ждёт конца идущего прогона - слова человека или агента
 * и найденное проверкой. Хранится в книге заданий: перезапуск IDE не теряет ни слов, ни находки,
 * которую скрипт проверки уже отметил у себя сказанной.
 */

/** Сколько запусков задание держит в очереди: больше - уже не «после текущего», а завал. */
export const QUEUE_MAX = 10

/** Пределы записи очереди на диске: слова - как текст задания, находка - с запасом на заметку. */
const WORDS_MAX = 20_000
const FOUND_MAX = 60_000
const ITEMS_MAX = 20

/** Желание запустить задание. */
export type StartWish = {
  trigger: TaskTrigger
  /** Срок расписания; 0 - не по расписанию. */
  dueAt: number
  /** Сначала проверка (плановый срок, run_now без слов). */
  check: boolean
  /** Слова к прогону: человека (кнопка run) или агента (run_now с текстом). */
  words: string
  wordsFrom: WordsFrom
  /** Что уже нашла проверка: из очереди прогон не проверяет второй раз. */
  found: string
  /** Уведомления, чьи кнопки начали запуск (дубль нажатия - ещё одно): им - ход запуска. */
  itemIds: string[]
}

export const wish = (
  patch: Partial<Omit<StartWish, 'itemIds'>> & Pick<StartWish, 'trigger'> & { itemId?: string },
): StartWish => {
  const { itemId = '', ...rest } = patch

  return {
    dueAt: 0,
    check: false,
    words: '',
    wordsFrom: 'person',
    found: '',
    ...rest,
    itemIds: itemId ? [itemId] : [],
  }
}

/** Тот же запуск: те же слова того же автора и та же находка. */
export const sameWish = (left: StartWish, right: StartWish): boolean =>
  left.words === right.words &&
  left.wordsFrom === right.wordsFrom &&
  left.found === right.found &&
  left.check === right.check

const TRIGGERS: readonly TaskTrigger[] = ['schedule', 'catchUp', 'manual', 'reply']

const wishOf = (raw: unknown): StartWish | null => {
  if (!isRecord(raw)) return null

  const trigger = TRIGGERS.find((one) => one === raw['trigger'])

  if (!trigger) return null

  return {
    trigger,
    dueAt: number(raw['dueAt']),
    check: raw['check'] === true,
    words: text(raw['words'], WORDS_MAX),
    wordsFrom: raw['wordsFrom'] === 'agent' ? 'agent' : 'person',
    found: text(raw['found'], FOUND_MAX),
    itemIds: (Array.isArray(raw['itemIds']) ? raw['itemIds'] : [])
      .filter((one): one is string => typeof one === 'string' && one.length <= 64)
      .slice(0, ITEMS_MAX),
  }
}

/** Очередь с диска: по заданию - список желаний; чужое и битое отбрасывается. */
export const queueOf = (raw: unknown): Map<string, StartWish[]> => {
  const queues = new Map<string, StartWish[]>()

  if (!isRecord(raw)) return queues

  for (const [taskId, list] of Object.entries(raw)) {
    const wishes = (Array.isArray(list) ? list : [])
      .map(wishOf)
      .filter((one): one is StartWish => one !== null)
      .slice(0, QUEUE_MAX)

    if (wishes.length > 0) queues.set(taskId, wishes)
  }

  return queues
}
