import { spawn } from 'node:child_process'

import { isRecord } from '@shared/records'

import { IS_WINDOWS, SPAWN_DETACHED } from '../../platform'
import { ProcessGroup } from '../../process/process-group'
import type { Environment } from '../../process/shell-env'
import { commandShell } from '../../agents/shell/shell-launch'
import type { FoundHook } from '../../harness/scan/found-item'

/** Что хук решил: отказ словами, слова для модели, другой вход инструмента. */
export type HookVerdict = {
  refusal: string | null
  context: string
  input: Record<string, unknown> | null
}

const OUTPUT_MAX = 100_000

/** Код выхода хука «нельзя»: причина - в stderr. */
const BLOCKED = 2

const NOTHING: HookVerdict = { refusal: null, context: '', input: null }

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

type Ended = { code: number | null; stdout: string; stderr: string }

const run = (
  hook: FoundHook,
  facts: object,
  cwd: string,
  env: Environment,
  signal?: AbortSignal,
): Promise<Ended> =>
  new Promise((resolve) => {
    const full = { ...env, ...hook.vars }
    // Как у самого Claude Code: хуки пишутся для sh, а не для оболочки человека.
    const shell = IS_WINDOWS
      ? commandShell(hook.command, full)
      : { file: '/bin/sh', args: ['-c', hook.command] }
    const child = spawn(shell.file, shell.args, {
      cwd,
      env: full,
      detached: SPAWN_DETACHED,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const group = new ProcessGroup(child)
    const ended: Ended = { code: null, stdout: '', stderr: '' }
    const stop = () => void group.stop()
    const timer = setTimeout(stop, hook.timeoutMs)

    signal?.addEventListener('abort', stop, { once: true })
    child.stdin.on('error', () => undefined)
    child.stdin.end(JSON.stringify(facts))
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      ended.stdout = (ended.stdout + chunk).slice(0, OUTPUT_MAX)
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      ended.stderr = (ended.stderr + chunk).slice(0, OUTPUT_MAX)
    })
    child.on('error', () => undefined)
    child.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
      resolve({ ...ended, code })
    })
  })

const parse = (stdout: string): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(stdout)

    return isRecord(value) ? value : null
  } catch {
    return null
  }
}

type HookPlace = { event: string; isContext: boolean }

/** Решение хука по его ответу. isContext - событие, где простой вывод идёт модели как есть. */
const verdictOf = (
  { code, stdout, stderr }: Ended,
  { event, isContext }: HookPlace,
): HookVerdict => {
  if (code === BLOCKED) return { ...NOTHING, refusal: stderr.trim() || 'Blocked by a hook.' }
  if (code !== 0) return NOTHING

  const answer = parse(stdout.trim())

  if (!answer) return { ...NOTHING, context: isContext ? stdout.trim() : '' }

  const own = isRecord(answer['hookSpecificOutput']) ? answer['hookSpecificOutput'] : {}
  const isHalted = answer['continue'] === false
  // «Дальше не надо» на конце хода - согласие кончить, а не просьба продолжить.
  const isRefused =
    event === 'Stop'
      ? answer['decision'] === 'block' && !isHalted
      : answer['decision'] === 'block' || isHalted || own['permissionDecision'] === 'deny'

  return {
    refusal: isRefused
      ? text(own['permissionDecisionReason']) ||
        text(answer['reason']) ||
        text(answer['stopReason']) ||
        'Blocked by a hook.'
      : null,
    context: text(own['additionalContext']),
    input: isRecord(own['updatedInput']) ? own['updatedInput'] : null,
  }
}

/** Все хуки события разом, как у Claude Code; отказ одного - отказ. */
export const runHooks = async (
  hooks: readonly FoundHook[],
  facts: object,
  place: HookPlace & { cwd: string; env: Environment; signal?: AbortSignal | undefined },
): Promise<HookVerdict> => {
  const verdicts = await Promise.all(
    hooks.map(async (hook) =>
      verdictOf(await run(hook, facts, place.cwd, place.env, place.signal), place),
    ),
  )

  return {
    refusal: verdicts.find((one) => one.refusal !== null)?.refusal ?? null,
    context: verdicts
      .map((one) => one.context)
      .filter(Boolean)
      .join('\n\n'),
    input: verdicts.find((one) => one.input !== null)?.input ?? null,
  }
}
