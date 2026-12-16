import type { AiWriting } from './ai-writing'
import type { TaskCode, TaskDraft } from './tasks'

/**
 * Задание, которое ИИ написал из слов человека: вид, имя, текст прогона, ритм, переключатели и
 * пределы поручения. Модель, усилие и разрешения ИИ не выбирает - их берут из формы, где человек
 * нажал Write task: сколько свободы дать прогону, решает он.
 */
export type TaskAuthored = Pick<
  TaskDraft,
  'kind' | 'name' | 'prompt' | 'schedule' | 'catchUp' | 'report' | 'goal'
>

/**
 * Почему ИИ не написал задание: нет Claude Code, не успел, ответил не по форме, отказ CLI
 * (detail - его слова, по-английски).
 */
export type TaskAuthorError = 'noClaude' | 'timeout' | 'unreadable' | 'failed'

/** Итог одного вопроса автору: написанное задание или отказ; отменённое - молча. */
export type TaskAuthorOutcome =
  | { ok: true; task: TaskAuthored }
  | { ok: false; cancelled: true }
  | { ok: false; cancelled: false; error: TaskAuthorError; detail: string }

/**
 * Почему задание из фона не встало: ИИ не написал (код и слова CLI) или написанное не сохранилось
 * (код сервиса заданий: проект ушёл из IDE, разовый срок уже прошёл, диск).
 */
export type TaskWritingFailure =
  { error: TaskAuthorError; detail: string } | { error: 'notSaved'; code: TaskCode }

/** Просьба написать задание: слова человека и форма в момент нажатия Write task. */
export type TaskWritingAsk = {
  /** Слова человека - подпись плашки, повтор и окно по Edit. */
  description: string
  /** Проект, провайдер, модель, разрешения: написанное ляжет поверх, с ней же откроется Edit. */
  draft: TaskDraft
}

/** Задание, которое ИИ пишет в фоне (ADR 0213), - плашка в списке проекта, пока не встанет. */
export type TaskWriting = AiWriting<TaskWritingAsk, TaskWritingFailure>

/** Ответ на Write task: плашки всех проектов или отказ кодом (проекта нет, провайдер только для чата). */
export type TaskWritingStarted =
  { ok: true; writings: TaskWriting[] } | { ok: false; code: TaskCode }
