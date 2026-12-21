import type { ClockFormatWire } from './planning-wire-types'

/**
 * Задания по расписанию и поручения на телефоне (ADR 0259). Папок машины и текста проверки здесь
 * нет: проект - ключом, у ритма и состояний - коды, слова даёт телефон.
 */

/**
 * Ритм задания (TaskSchedule окна): manual, once, interval, daily, weekly, monthly. at и окна -
 * минуты от полуночи, дни - 1 понедельник … 7 воскресенье, every - шаг interval в минутах.
 */
export type TaskScheduleWire = {
  repeat: string
  at: number
  days: number[]
  monthDay: number
  date: string
  every: number
  windows: { from: number; to: number }[]
}

/** Задание в списке. nextAt - ближайший срок (мс, часы IDE), 0 - нет. */
export type TaskWire = {
  id: string
  /** schedule - прогон на срок ритма, goal - поручение «до результата». */
  kind: string
  name: string
  /** Что велено сделать: текст задания, длинный урезан с пометкой. */
  prompt: string
  provider: string
  schedule: TaskScheduleWire
  enabled: boolean
  nextAt: number
  /** Ближайший срок человек велел пропустить. */
  skipped: boolean
  /** Есть ли у ритма следующий срок после ближайшего: только такой и можно пропустить. */
  skippable: boolean
  /** Идёт проверка перед запуском; сколько запусков ждёт конца идущего прогона. */
  checking: boolean
  queued: number
  /** Проверка перед запуском в сбое: что она сказала; пусто - всё в порядке. */
  checkFailure: string
}

/**
 * Прогон в списке. state - running, waiting, sleeping, done, failed, stopped, skipped; failure и
 * skip - коды причины (у телефона на них слова), пусто - нет.
 */
export type TaskRunSummaryWire = {
  id: string
  taskId: string
  taskName: string
  provider: string
  state: string
  trigger: string
  startedAt: number
  endedAt: number
  failure: string
  skip: string
  /** Начало отчёта, одной-двумя строками. */
  preview: string
  costUsd: number
  /** Сколько вопросов прогона ждут человека: ответить на них - в уведомлениях. */
  asking: number
  /** Сколько одинаковых пропусков подряд свёрнуто в эту строку. */
  folded: number
}

/** Список проекта: cut - старые прогоны не влезли в кадр. */
export type TasksWire = {
  tasks: TaskWire[]
  runs: TaskRunSummaryWire[]
  clock: ClockFormatWire
  cut: boolean
}

/** Чего ждёт спящее поручение: словами модели и до какого момента; until 0 - без срока. */
export type TaskWaitWire = { reason: string; until: number; person: boolean }

/** Прогон целиком: отчёт разметкой, сбой подробностью, уведомления с его открытыми вопросами. */
export type TaskRunWire = TaskRunSummaryWire & {
  projectKey: string
  report: string
  detail: string
  /** Есть ли разговор: журнал, продолжение и вкладка; у не поднявшегося прогона его нет. */
  hasChat: boolean
  /** Прогон поручения: спит до события, будить его можно раньше. */
  goal: boolean
  wait: TaskWaitWire | null
  /** Открытые уведомления с вопросами этого прогона - по id, телефон ведёт на них. */
  questions: string[]
}

/** Разговор прогона открыт вкладкой: куда телефону перейти. */
export type TaskChatWire = { projectKey: string; conversationId: string }
