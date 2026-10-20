import { execFile } from 'node:child_process'

import type { ClaudeCli } from '../cli/cli-locator'
import { CLI_VERSION_TIMEOUT_MS } from './feedback.constants'

/** Что известно о машине без процессов: версии IDE, Electron и Chromium, система. */
export type SystemFacts = { appVersion: string; electron: string; chrome: string; os: string }

/**
 * Версия CLI: undefined - ещё читается, пустая строка - прочитать не вышло (это тоже факт
 * о машине), иначе номер.
 */
export type CliVersionFact = string | undefined

/** «2.1.4 (Claude Code)» - слова в скобках строке, которая и так называет CLI, ничего не дают. */
export const versionFrom = (output: string): string =>
  (output.trim().split('\n')[0] ?? '').split(' (')[0]?.trim() ?? ''

/**
 * Четыре строки в начале отчёта: что за IDE, на чём, на какой системе и с каким Claude
 * Code. Первое, о чём спрашивает любой, кто читает баг, и последнее, что может назвать
 * сообщающий: версия CLI живёт в CLI, и узнать её - значит идти в терминал.
 */
export const environmentLines = (system: SystemFacts, cli: CliVersionFact): string[] => [
  `Amazing IDE ${system.appVersion}`,
  `Electron ${system.electron} (Chromium ${system.chrome})`,
  system.os,
  cli === undefined
    ? 'Claude Code (still reading its version)'
    : cli
      ? `Claude Code ${cli}`
      : 'Claude Code (version could not be read)',
]

/** `claude --version`; не ответил или не нашёлся - пустая строка. */
export const readCliVersion = (cli: ClaudeCli | null): Promise<string> =>
  new Promise((resolve) => {
    if (!cli) return resolve('')

    execFile(
      cli.binary,
      ['--version'],
      { env: cli.env, timeout: CLI_VERSION_TIMEOUT_MS, encoding: 'utf8' },
      (error, stdout) => resolve(error ? '' : versionFrom(stdout)),
    )
  })
