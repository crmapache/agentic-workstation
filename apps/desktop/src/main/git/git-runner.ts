import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import type { GitActionResult } from '@shared/git'

import { stderrOf, firstLine, summarizeGitError } from './git-output'
import { GIT_ENV_OVERRIDES, GIT_LOCAL_TIMEOUT_MS } from './git.constants'

const run = promisify(execFile)

/** Что проект добавляет окружению команд человека: хуки git - тоже процессы проекта (ADR 0319). */
let projectEnv = (_cwd: string): Record<string, string> => ({})

export const provideGitProjectEnv = (of: (cwd: string) => Record<string, string>): void => {
  projectEnv = of
}

/** Команда git в папке проекта. Ошибка - исключение execFile с кодом и stderr. */
export const git = (
  cwd: string,
  args: string[],
  timeout = GIT_LOCAL_TIMEOUT_MS,
  env: Record<string, string> = {},
) => run('git', args, { cwd, timeout, env: { ...process.env, ...GIT_ENV_OVERRIDES, ...env } })

/**
 * Команда git, вывод которой - байты файла, а не ответ: без перекодировки и не больше
 * maxBuffer (дальше execFile бросает ERR_CHILD_PROCESS_STDIO_MAXBUFFER).
 */
export const gitBytes = (cwd: string, args: string[], maxBuffer: number) =>
  run('git', args, {
    cwd,
    timeout: GIT_LOCAL_TIMEOUT_MS,
    maxBuffer,
    encoding: 'buffer',
    env: { ...process.env, ...GIT_ENV_OVERRIDES },
  })

/** То же, но итог - для человека: первая строка ответа или то, что сказал git. */
export const gitAction = async (
  cwd: string,
  args: string[],
  timeout?: number,
): Promise<GitActionResult> => {
  try {
    const { stdout, stderr } = await git(cwd, args, timeout, projectEnv(cwd))

    // git пишет ход работы в stderr даже при успехе (switch, push) - берём что есть.
    return { ok: true, summary: firstLine(stdout) || firstLine(stderr) }
  } catch (error) {
    return { ok: false, details: summarizeGitError(stderrOf(error)) }
  }
}

/** Отказ без вызова git: проверка на нашей стороне не прошла. */
export const refuse = (details: string): GitActionResult => ({ ok: false, details })
