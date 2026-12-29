import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'

import { SPAWN_DETACHED } from '../../platform'
import { ProcessGroup } from '../../process/process-group'
import type { Environment } from '../../process/shell-env'
import { launchTarget } from '../../windows/cmd-launch'

const START_MS = 15_000

/** Исполнитель поднят: порт на этом компьютере, ключ к нему и остановка. */
export type CodexHands = { port: number; token: string; stop: () => Promise<void> }

/**
 * «Руки» агента у гостя: `codex exec-server` в папке проекта с окружением человека. Вход в OpenAI
 * ему не нужен. Порт - только этого компьютера и только с ключом: хозяин приходит по туннелю, а
 * другая программа гостя запускать через него команды не может. spawnsGroups - команды агента Codex
 * ведёт каждую в своей группе.
 */
export const startCodexHands = async (
  cli: { binary: string; env: Environment },
  projectPath: string,
): Promise<CodexHands> => {
  const token = randomBytes(32).toString('base64url')
  const digest = createHash('sha256').update(token).digest('hex')
  const target = launchTarget(cli.binary, [
    'exec-server',
    '--listen',
    'ws://127.0.0.1:0',
    '--ws-auth',
    'capability-token',
    '--ws-token-sha256',
    digest,
  ])
  const child = spawn(target.file, target.args, {
    cwd: projectPath,
    env: cli.env,
    detached: SPAWN_DETACHED,
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsVerbatimArguments: target.verbatim,
  })
  const group = new ProcessGroup(child, true)

  const port = await new Promise<number>((resolve, reject) => {
    const fail = (why: string) => reject(new Error(`codex exec-server: ${why}`))
    const timer = setTimeout(() => fail('no address in time'), START_MS)

    child.once('error', (error) => fail(error.message))
    child.once('close', () => fail('exited'))
    createInterface({ input: child.stdout }).on('line', (line) => {
      const found = /ws:\/\/127\.0\.0\.1:(\d+)/.exec(line)?.[1]

      if (!found) return

      clearTimeout(timer)
      resolve(Number(found))
    })
  }).catch(async (error: unknown) => {
    await group.stop()
    throw error
  })

  return { port, token, stop: () => group.stop() }
}
