import { rm, mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Task, TaskCheckState } from '@shared/tasks'
import { SECOND_MS } from '@shared/time-units'

import { sameCheck, failureKey } from './task-check-parse'
import { checkEnv, runCheck } from './task-check-run'
import type { CheckRunResult } from './task-check-run'

/**
 * Проверки перед запуском заданий (ADR 0241): одна идущая на задание, окружение команды (память
 * проверки, время прошлой, браузер на время проверки), итог в задании и уведомления о сбое и
 * восстановлении. Прогон по итогу поднимает TaskStarts.
 */

/** Вывод проверки в задании - не длиннее этого; весь - файлом рядом, путь в задании. */
export const CHECK_INLINE_MAX = 50_000

/** Сколько файлов полного вывода помнить на задание: прогон читает свой, старые не нужны. */
const OUTPUTS_KEPT = 5

/** Доступ проверки к браузеру: переменные для команды и конец доступа. */
export type CheckGrant = { env: Record<string, string>; release: () => void }

/**
 * Браузер на время проверки (check-bridge.ts): ключ живёт до release. Строка - почему доступа
 * нет (коннектор Browser выключен, не виден в проекте).
 */
export type CheckBrowserPort = {
  grant: (task: Task) => Promise<CheckGrant | string>
  /** Закрыть постоянные вкладки проверки задания: оно удалено или адреса поменялись. */
  forget: (taskId: string) => Promise<void>
}

/** Что говорить человеку: сбой проверки (одно уведомление на одну ошибку) и восстановление. */
export type CheckNotices = {
  failed: (task: Task, detail: string) => void
  recovered: (task: Task) => void
}

export type TaskChecksHost = {
  dataDir: string
  shellEnv: () => Promise<Record<string, string>>
  browser: () => CheckBrowserPort | null
  harnessEnv: (projectPath: string) => Record<string, string>
  notices: () => CheckNotices | null
  /** Итог проверки - в задание (свежее из книги; удалённое не возвращается). */
  saveState: (taskId: string, state: TaskCheckState) => Promise<void>
  /** Задание из книги сейчас: удалённому и сменившему проверку итог не пишется. */
  current: (taskId: string) => Task | undefined
  /** Идущих проверок стало больше или меньше: окну - «Checking…». */
  changed: () => void
}

/** Что нашла проверка: нового нет, работа (текст для задания) или сбой. */
export type CheckFound =
  { outcome: 'quiet' } | { outcome: 'work'; text: string } | { outcome: 'failed'; detail: string }

/** Текст вывода для задания: длинный - началом и путём к полному файлу. */
export const foundText = (output: string, cut: boolean, file: string | null): string => {
  const head = output.length > CHECK_INLINE_MAX ? output.slice(0, CHECK_INLINE_MAX) : output
  const notes = [
    file ? `The full output (${output.length} characters) is in the file ${file}.` : '',
    cut ? 'The check printed more than the IDE keeps; the end of its output is missing.' : '',
  ].filter(Boolean)

  return [head.trimEnd(), ...notes].join('\n\n')
}

export class TaskChecks {
  private readonly running = new Map<string, AbortController>()

  constructor(private readonly host: TaskChecksHost) {}

  isChecking(taskId: string): boolean {
    return this.running.has(taskId)
  }

  ids(): string[] {
    return [...this.running.keys()]
  }

  /** Папка проверки задания: память (`state/`) и файлы полного вывода. */
  folderOf(taskId: string): string {
    return join(this.host.dataDir, 'task-checks', taskId)
  }

  /**
   * Выполнить проверку задания. Вторая проверка того же задания, пока идёт первая, не
   * начинается (null): часы и кнопка не поднимают две команды разом.
   */
  async check(task: Task): Promise<CheckFound | null> {
    if (this.running.has(task.id)) return null

    const abort = new AbortController()

    this.running.set(task.id, abort)
    this.host.changed()

    try {
      const startedAt = Date.now()
      const found = await this.run(task, abort.signal)
      const fresh = this.host.current(task.id)

      // Погашенная выходом IDE или удалением задания проверка - не сбой: ни итога, ни уведомления.
      // Проверку поменяли, пока шла прежняя, - её итог к новой не относится.
      if (abort.signal.aborted || !fresh || !sameCheck(fresh.check, task.check)) return null

      await this.settle(fresh, found, startedAt)

      return found
    } finally {
      this.running.delete(task.id)
      this.host.changed()
    }
  }

  /** Задание удалено: идущая проверка гаснет, её вкладки закрываются, память и выводы уходят. */
  async forget(taskId: string): Promise<void> {
    this.running.get(taskId)?.abort()
    await this.forgetBrowser(taskId)
    await rm(this.folderOf(taskId), { recursive: true, force: true }).catch(() => undefined)
  }

  /** Браузер проверки поменялся или убран: прежние вкладки не нужны, новые откроются сами. */
  async forgetBrowser(taskId: string): Promise<void> {
    await this.host
      .browser()
      ?.forget(taskId)
      .catch(() => undefined)
  }

  /** Проверку задания поменяли: идущая прежняя гаснет, её итог не пишется. */
  cancel(taskId: string): void {
    this.running.get(taskId)?.abort()
  }

  /** Выход из IDE: идущие проверки гаснут, прогонов по ним не будет. */
  stopAll(): void {
    for (const abort of this.running.values()) abort.abort()
  }

  private async run(task: Task, signal: AbortSignal): Promise<CheckFound> {
    const folder = this.folderOf(task.id)
    const stateDir = join(folder, 'state')
    const grant = task.check.browser ? await this.grantBrowser(task) : null

    if (typeof grant === 'string') return { outcome: 'failed', detail: grant }

    try {
      await mkdir(stateDir, { recursive: true })

      const since = task.checkState.sinceAt
      const env = checkEnv(await this.host.shellEnv(), {
        AW_TASK_ID: task.id,
        AW_CHECK_STATE_DIR: stateDir,
        AW_CHECK_SINCE: since ? new Date(since).toISOString() : '',
        ...this.host.harnessEnv(task.projectPath),
        ...grant?.env,
      })
      const result = await runCheck({
        command: task.check.command,
        cwd: task.projectPath,
        env,
        timeoutMs: task.check.timeoutSec * SECOND_MS,
        signal,
      })

      return await this.foundOf(task.id, result)
    } catch (error) {
      return { outcome: 'failed', detail: error instanceof Error ? error.message : String(error) }
    } finally {
      if (grant) grant.release()
    }
  }

  private async grantBrowser(task: Task): Promise<CheckGrant | string> {
    return (await this.host.browser()?.grant(task)) ?? 'The browser for checks is not ready yet.'
  }

  /** Длинный вывод - файлом в папке проверки: в задание идёт начало и путь. */
  private async foundOf(taskId: string, result: CheckRunResult): Promise<CheckFound> {
    if (result.outcome !== 'work') return result
    if (result.output.length <= CHECK_INLINE_MAX) {
      return { outcome: 'work', text: foundText(result.output, result.cut, null) }
    }

    const folder = this.folderOf(taskId)
    const file = join(folder, `output-${Date.now()}.txt`)

    await writeFile(file, result.output, 'utf8')
    await this.pruneOutputs(folder)

    return { outcome: 'work', text: foundText(result.output, result.cut, file) }
  }

  private async pruneOutputs(folder: string) {
    const files = (await readdir(folder).catch(() => [] as string[]))
      .filter((name) => /^output-\d+\.txt$/.test(name))
      .sort()
    const old = files.slice(0, Math.max(0, files.length - OUTPUTS_KEPT))

    await Promise.all(old.map((name) => rm(join(folder, name), { force: true })))
  }

  /**
   * Итог - в задание, человеку - только перемены: первый сбой и сбой с другой причиной -
   * уведомлением (то же уведомление заменяется, ADR 0243), удачный итог после сбоя - «снова
   * работает» один раз. Та же ошибка подряд ничего нового не шлёт.
   */
  private async settle(task: Task, found: CheckFound, startedAt: number) {
    const before = task.checkState
    const failed = found.outcome === 'failed'
    const detail = failed ? found.detail : ''
    const state: TaskCheckState = {
      at: Date.now(),
      outcome: found.outcome,
      detail,
      failing: failed,
      // Удачная - с начала этой проверки: что пришло, пока она шла, спросит следующая.
      sinceAt: failed ? before.sinceAt : startedAt,
    }

    await this.host.saveState(task.id, state)

    const notices = this.host.notices()

    // Уведомление - сообщение человеку, а не часть задания: его сбой не обрывает запись пропуска.
    try {
      if (failed && (!before.failing || failureKey(before.detail) !== failureKey(detail))) {
        notices?.failed(task, detail)
      } else if (!failed && before.failing) {
        notices?.recovered(task)
      }
    } catch (error) {
      console.warn('[tasks] уведомление проверки не встало:', error)
    }
  }
}
