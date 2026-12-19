import { spawn } from 'node:child_process'

import { IS_WINDOWS, SPAWN_DETACHED } from '../platform'
import { ProcessGroup } from '../process/process-group'
import { PRIVATE_ENV_NAMES, PRIVATE_ENV_PREFIXES } from '../terminal/terminal.constants'

/**
 * Одна проверка перед запуском задания (ADR 0241): команда оболочки человека в папке проекта,
 * без ввода, с потолком по времени. Своя группа процессов: таймаут и выход IDE гасят всё, что
 * команда запустила (curl, node, python), а не только саму оболочку.
 */

/** Сколько вывода держать в памяти: дальше команда пишет в пустоту, итог помечен обрезанным. */
export const CHECK_CAPTURE_MAX = 5 * 1024 * 1024

/** Сколько ждать конца вывода после гашения по таймауту, прежде чем закончить проверку самим. */
const LATE_CLOSE_MS = 2000

/** Хвост stderr в причине сбоя: последняя строка - заголовок, остальное - подробность. */
const STDERR_TAIL = 1500

export type CheckRunResult =
  | { outcome: 'quiet' }
  | { outcome: 'work'; output: string; cut: boolean }
  | { outcome: 'failed'; detail: string }

export type CheckRunRequest = {
  command: string
  cwd: string
  env: Readonly<Record<string, string>>
  timeoutMs: number
  signal?: AbortSignal | undefined
}

const isPrivate = (name: string) =>
  (PRIVATE_ENV_NAMES as readonly string[]).includes(name) ||
  PRIVATE_ENV_PREFIXES.some((prefix) => name.startsWith(prefix))

/** Окружение проверки: оболочка входа человека без личных переменных IDE и Electron, плюс свои. */
export const checkEnv = (
  base: Readonly<Record<string, string | undefined>>,
  own: Readonly<Record<string, string>>,
): Record<string, string> => {
  const env: Record<string, string> = {}

  for (const [name, value] of Object.entries(base)) {
    if (value !== undefined && !isPrivate(name)) env[name] = value
  }

  return { ...env, ...own }
}

const lastLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1) ?? ''

/**
 * Причина сбоя: первая строка - заголовок (код выхода или таймаут и последняя строка stderr), по
 * нему сбои сравниваются (`failureKey`); дальше - хвост stderr.
 */
export const failureText = (headline: string, stderr: string): string => {
  const tail = stderr.trim().slice(-STDERR_TAIL)
  const said = lastLine(tail)

  return [said ? `${headline}: ${said}` : headline, tail && tail !== said ? tail : '']
    .filter(Boolean)
    .join('\n')
}

/** Оболочка человека: на маке и Linux - его SHELL (zsh по умолчанию), на Windows - cmd. */
const shellOf = (command: string, env: Readonly<Record<string, string>>) =>
  IS_WINDOWS
    ? { file: command, args: [] as string[], shell: true }
    : { file: env['SHELL'] || '/bin/zsh', args: ['-c', command], shell: false }

/**
 * Выполнить команду проверки. Код 0 и пустой вывод - нового нет, код 0 и вывод - работа,
 * остальное (код, таймаут, не запустилась) - сбой со словами stderr.
 */
export const runCheck = (request: CheckRunRequest): Promise<CheckRunResult> =>
  new Promise((resolve) => {
    const shell = shellOf(request.command, request.env)
    const child = spawn(shell.file, shell.args, {
      cwd: request.cwd,
      env: request.env,
      detached: SPAWN_DETACHED,
      shell: shell.shell,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    const group = new ProcessGroup(child)
    const out: string[] = []
    let size = 0
    let cut = false
    let stderr = ''
    let timedOut = false
    let settled = false
    let late: ReturnType<typeof setTimeout> | undefined
    const timeoutText = () =>
      failureText(`Timed out after ${Math.round(request.timeoutMs / 1000)} s`, stderr)
    const timer = setTimeout(() => {
      timedOut = true
      group.kill()
      // Процесс в своей группе (`setsid`, `start /b`) держит вывод и после гашения нашей группы:
      // close тогда не придёт никогда, а задание осталось бы «проверяется» до перезапуска IDE.
      late = setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
        done({ outcome: 'failed', detail: timeoutText() })
      }, LATE_CLOSE_MS)
    }, request.timeoutMs)
    const cancel = () => void group.stop()

    if (request.signal?.aborted) cancel()
    else request.signal?.addEventListener('abort', cancel, { once: true })

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      if (size >= CHECK_CAPTURE_MAX) {
        cut = true

        return
      }

      out.push(chunk)
      size += chunk.length
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL * 4)
    })

    const done = (result: CheckRunResult) => {
      if (settled) return

      settled = true
      clearTimeout(timer)
      clearTimeout(late)
      request.signal?.removeEventListener('abort', cancel)
      resolve(result)
    }

    child.once('error', (error) =>
      done({ outcome: 'failed', detail: failureText('The check did not start', error.message) }),
    )
    child.once('close', (code) => {
      const output = out.join('')

      if (timedOut) return done({ outcome: 'failed', detail: timeoutText() })

      if (request.signal?.aborted) {
        return done({ outcome: 'failed', detail: 'The check was stopped.' })
      }

      if (code !== 0) {
        return done({ outcome: 'failed', detail: failureText(`Exit code ${code ?? '?'}`, stderr) })
      }

      done(output.trim() ? { outcome: 'work', output, cut } : { outcome: 'quiet' })
    })
  })
