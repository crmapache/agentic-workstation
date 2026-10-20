import type { ControlRequest } from '../cli/cli-messages'
import { noteDiagnostic } from './diagnostics-log'
import { DIAGNOSTICS_STDERR_LINES } from './feedback.constants'

/**
 * Что журнал диагностики узнаёт о процессах CLI. Только вид события и факты о нём
 * (код выхода, модель, вид запроса), никогда текст разговора: эти строки уезжают в
 * отчёте. Каждая функция - одна строка у места события (spawn.ts, cli-process.ts).
 */

/** Как поднят процесс разговора - то, о чём спрашивают первым, читая баг. */
export type ProcessStart = {
  resume: boolean
  fork: boolean
  model: string | null
  effort: string | null
  mode: string
}

export const noteProcessStart = ({ resume, fork, model, effort, mode }: ProcessStart): void => {
  const kind = fork ? 'fork' : resume ? 'resume' : 'new'

  noteDiagnostic(
    'process',
    `started ${kind}  model ${model ?? 'default'}  effort ${effort ?? 'default'}  mode ${mode}`,
  )
}

/** Процесс закрылся: кодом или сигналом (погасили сами, упал, убит системой). */
export const noteProcessExit = (code: number | null): void =>
  noteDiagnostic('process', code === null ? 'exited by signal' : `exited with code ${code}`)

/** Процесс не запустился вовсе: код ошибки системы (ENOENT, EACCES), без пути. */
export const noteSpawnError = (code: string | undefined): void =>
  noteDiagnostic('process', `could not start: ${code ?? 'unknown error'}`)

/**
 * Вывод stderr - строками, не больше нескольких за кусок: болтливый CLI не должен
 * вытеснить из журнала всё остальное. Пути и имя вычищает сам журнал.
 */
export const noteStderr = (chunk: string): void => {
  const lines = chunk
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines.slice(-DIAGNOSTICS_STDERR_LINES)) noteDiagnostic('stderr', line)
}

/** Строка потока, на которой обработчик упал, - по типу строки, без содержимого. */
export const noteLineFailure = (type: string): void =>
  noteDiagnostic('cli', `a "${type}" line failed to handle`)

/**
 * Вопрос CLI к панели: разрешение на инструмент (по имени инструмента, без команды и
 * пути), снятый вопрос или запрос другого вида - след смены протокола. Ровно то, что
 * надо видеть в отчёте о зависшем ходе: висел ли он на вопросе и на каком.
 */
export const noteControlRequest = (request: ControlRequest): void => {
  if (request.type === 'control_cancel_request') return noteDiagnostic('cli', 'question withdrawn')

  const subtype = request.request?.subtype ?? ''
  const tool = request.request?.['tool_name']

  noteDiagnostic(
    'cli',
    subtype === 'can_use_tool'
      ? `permission asked for ${typeof tool === 'string' ? tool : 'a tool'}`
      : `control request "${subtype}"`,
  )
}
