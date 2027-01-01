import { createHash } from 'node:crypto'
import { link, lstat, mkdir, symlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { HARNESS_APPROVED_ENV } from '@shared/project-harness'

import { IS_WINDOWS } from '../../platform'
import { AUTH_ENV } from '../account/codex-accounts'
import type { Environment } from '../../process/shell-env'
import { orRefuse } from '../../project-harness/harness-refusal'
import type { HarnessPolicy } from '../../project-harness/project-harness'

/**
 * Чистый профиль Codex для проекта «только проектный харнес» (ADR 0319), проверено на 0.180.0
 * подставной моделью. Своя папка CODEX_HOME отрезает личные AGENTS.md, config.toml, hooks.json,
 * agents, skills, rules, prompts и серверы MCP разом. Вход в ней не хранится вовсе: его отдаёт IDE
 * (codex-tokens.ts) - ссылка на auth.json пережила бы только до первого обновления токена, Codex
 * заменяет файл целиком. Разговоры - общие: история, продолжение и имена те же, что и раньше.
 */

/** Папка дома Codex, где видно, что человек видит сам: CODEX_HOME из окружения или ~/.codex. */
export const sharedCodexHome = (env: Environment): string =>
  env['CODEX_HOME'] || join(env['HOME'] || homedir(), '.codex')

/** Журналы разговоров и замки их писателей - ссылками на общую папку. */
const SHARED_DIRS = ['sessions', 'archived_sessions', 'thread-writer-locks', 'shell_snapshots']
const SHARED_FILES = ['session_index.jsonl']

const isThere = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  )

const unlessThere = async (path: string, make: () => Promise<void>): Promise<void> => {
  if (await isThere(path)) return

  // Тот же профиль в ту же секунду готовит другой запуск: ссылка уже встала - это она и есть.
  await make().catch(async (error: unknown) => {
    if (!(await isThere(path))) throw error
  })
}

const linkShared = async (shared: string, home: string): Promise<void> => {
  for (const name of SHARED_DIRS) {
    await mkdir(join(shared, name), { recursive: true })
    await unlessThere(join(home, name), () =>
      symlink(join(shared, name), join(home, name), IS_WINDOWS ? 'junction' : undefined),
    )
  }

  for (const name of SHARED_FILES) {
    const source = join(shared, name)

    await writeFile(source, '', { flag: 'a' })
    // Ссылку на файл Windows без режима разработчика не даёт, жёсткую - даёт.
    await unlessThere(join(home, name), () =>
      IS_WINDOWS ? link(source, join(home, name)) : symlink(source, join(home, name)),
    )
  }
}

/** Строка TOML: её экранирование - подмножество JSON. */
const toml = (text: string): string => JSON.stringify(text)

/**
 * Флаги поверх профиля: они старше настроек проекта, и отрезанное он себе не вернёт. Приложения и
 * плагины приходят с аккаунтом ChatGPT, память - общая на все проекты. Без признаков корня Codex не
 * поднимается выше папки проекта. Доверие проекту - сама настройка, хуки - только одобренные.
 */
const profileArgs = (policy: HarnessPolicy, cwd: string): string[] => {
  const trusted = [...new Set([cwd, policy.root])].map(
    (path) => `${toml(path)}={trust_level="trusted"}`,
  )
  const hooks = Object.entries(policy.codexHooks).map(
    ([key, hash]) => `${toml(key)}={trusted_hash=${toml(hash)}}`,
  )

  return [
    ...['apps', 'plugins', 'memories'].flatMap((feature) => ['--disable', feature]),
    '-c',
    'cli_auth_credentials_store="ephemeral"',
    '-c',
    'project_root_markers=[]',
    '-c',
    `projects={${trusted.join(', ')}}`,
    ...(hooks.length > 0 ? ['-c', `hooks.state={${hooks.join(', ')}}`] : []),
  ]
}

export type CodexProfile = { home: string; args: string[]; env: Environment }

/** Профиль проекта: один на исходный проект, у его worktree - тот же. Не собрался - отказ. */
export const codexProfile = (request: {
  policy: HarnessPolicy
  cwd: string
  dataDir: string
  /** Окружение оболочки входа, без папки аккаунта. */
  env: Environment
}): Promise<CodexProfile> =>
  orRefuse('settings', async () => {
    const { policy, cwd, dataDir, env } = request
    const shared = sharedCodexHome(env)
    const name = createHash('sha256').update(policy.root).digest('hex').slice(0, 16)
    const home = join(dataDir, 'project-harness', 'codex', name)

    await mkdir(home, { recursive: true, mode: 0o700 })
    await linkShared(shared, home)

    return {
      home,
      args: profileArgs(policy, cwd),
      env: {
        ...env,
        CODEX_HOME: home,
        CODEX_SQLITE_HOME: env['CODEX_SQLITE_HOME'] || shared,
        [HARNESS_APPROVED_ENV]: policy.approvedHash,
        // Ключ из окружения перебил бы вход, который отдаёт IDE.
        ...Object.fromEntries(AUTH_ENV.map((key) => [key, ''])),
      },
    }
  })
