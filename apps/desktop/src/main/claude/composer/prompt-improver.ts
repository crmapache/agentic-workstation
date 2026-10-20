import { spawn } from 'node:child_process'

import type { ImproveOutcome, ImproveRequest } from '@shared/claude-draft'
import type { SettingSources } from '@shared/claude-prefs'

import { cliHelp } from '../cli/cli-help'
import type { ClaudeCli } from '../cli/cli-locator'
import { ProcessGroup } from '../cli/process-group'
import { settingSourcesArg } from '../settings/setting-layers'
import {
  IMPROVE_MODEL,
  IMPROVE_EFFORT,
  IMPROVE_TIMEOUT_MS,
  IMPROVE_SYSTEM_PROMPT,
  IMPROVE_FALLBACK_MODEL,
} from './composer.constants'
import { improveBody } from './improve-body'

/**
 * Кнопка «улучшить промпт»: черновик переписывает отдельный `claude -p`, а не разговор
 * - иначе переписывание легло бы в его транскрипт чужим ходом и считалось бы моделью и
 * усилием вкладки. Запуск нарочно голый (как в ACC): без инструментов (иначе это агент,
 * который спросит разрешение, которое некому дать), без настроек машины (`--safe-mode`:
 * CLAUDE.md «отвечай по-русски» переводил бы английский черновик), без MCP (их описания
 * - основная цена такого запуска) и без записи сессии в историю. Слои настроек - те же,
 * что у разговоров проекта (Settings sources): запуск идёт в папке проекта, и иначе ушёл
 * бы на шлюз из `env` репозитория, который человек только что отключил (как в ACC).
 */

/**
 * Аргументы запуска: только флаги, которые эта версия CLI знает; рамка - одной строкой.
 * sources - выбранные слои проекта; «все» - флага нет, как у процесса разговора.
 */
export const improveArgs = (help: string, sources: SettingSources): string[] | null => {
  // Без --tools переписчик - агент с инструментами: безопасно так не запустить.
  if (!help.includes('--tools')) return null

  const flag = (name: string, ...value: string[]) => (help.includes(name) ? [name, ...value] : [])
  const layers = settingSourcesArg(sources)

  return [
    '-p',
    '--tools',
    '',
    ...flag('--model', IMPROVE_MODEL),
    ...flag('--fallback-model', IMPROVE_FALLBACK_MODEL),
    ...flag('--effort', IMPROVE_EFFORT),
    ...flag('--system-prompt', IMPROVE_SYSTEM_PROMPT),
    ...flag('--safe-mode'),
    ...flag('--strict-mcp-config'),
    ...flag('--no-session-persistence'),
    ...(layers === null ? [] : flag('--setting-sources', layers)),
  ]
}

type Run = { code: number | null; stdout: string; timedOut: boolean }

/** Запуск со вводом в stdin; своя группа процессов - выход из IDE гасит и его. */
const runWithInput = (cli: ClaudeCli, args: string[], cwd: string, input: string) =>
  new Promise<Run>((resolve) => {
    const child = spawn(cli.binary, args, {
      cwd,
      env: cli.env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const group = new ProcessGroup(child)
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      group.kill()
    }, IMPROVE_TIMEOUT_MS)

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.stdin.on('error', () => undefined)
    child.once('error', (error) => {
      clearTimeout(timer)
      console.warn('[claude] улучшение промпта не запустилось:', error.message)
      resolve({ code: null, stdout, timedOut })
    })
    child.once('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) console.warn('[claude] улучшение промпта:', code, stderr.slice(-2000))
      resolve({ code, stdout, timedOut })
    })
    child.stdin.end(input)
  })

/** Где и с какими слоями настроек переписывать (решает ComposerTools). */
export type ImprovePlace = { cwd: string; sources: SettingSources }

/**
 * Переписать черновик. cwd - папка проекта, если ей доверились (её настройки решают,
 * куда идёт запрос), иначе домашняя: в недоверенной папке CLI не запускается никак.
 */
export const improvePrompt = async (
  cli: ClaudeCli,
  { cwd, sources }: ImprovePlace,
  request: ImproveRequest,
  instructions: string,
): Promise<ImproveOutcome> => {
  const args = improveArgs(await cliHelp(cli), sources)

  if (!args) return { ok: false, reason: 'outdated' }

  const run = await runWithInput(cli, args, cwd, improveBody(request, instructions))
  const text = run.stdout.trim()

  if (run.timedOut) return { ok: false, reason: 'timeout' }
  if (run.code !== 0) return { ok: false, reason: 'failed' }

  return text ? { ok: true, text } : { ok: false, reason: 'empty' }
}
