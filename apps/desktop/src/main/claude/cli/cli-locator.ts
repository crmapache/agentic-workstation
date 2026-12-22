import { stat } from 'node:fs/promises'

import { runQuiet, askShellFor, findCommand } from '../../process/binary-locator'
import type { Environment } from '../../process/shell-env'
import { loginShellEnv } from '../../process/shell-env'
import type { CliFeatures } from './cli-features'
import { parseCliFeatures } from './cli-features'
import { checkCliPath } from './cli-path'
import { CLAUDE_COMMAND } from './cli.constants'

/** Где нашёлся CLI, с каким окружением его запускать и что он умеет. */
export type ClaudeCli = { binary: string; env: Environment; features: CliFeatures }

const featuresByBinary = new Map<string, Promise<CliFeatures | null>>()

/**
 * Что умеет версия, которая стоит по этому пути сейчас; null - на `--help` не ответила. Справка
 * читается раз на файл и его дату: повторный вопрос стоит одного stat, а обновлённая программа
 * спрашивается заново. Молчание не запоминается: первый запуск после обновления бывает дольше
 * срока, и старые «осторожные» возможности остались бы до выхода из IDE.
 */
export const readFeatures = async (
  binary: string,
  env: Environment,
): Promise<CliFeatures | null> => {
  const key = `${binary}:${(await stat(binary)).mtimeMs}`
  let features = featuresByBinary.get(key)

  if (!features) {
    features = runQuiet(binary, ['--help'], env).then((help) => {
      if (help) return parseCliFeatures(help)

      featuresByBinary.delete(key)

      return null
    })
    featuresByBinary.set(key, features)
  }

  return features
}

/**
 * Ищет Claude Code там, где его видит терминал человека, а на Windows - ещё там, куда его
 * ставят установщик, winget, npm и Scoop, даже если PATH IDE их не знает. Найденное - всегда
 * сама программа (claude.exe), а не обёртка npm. Не нашёлся - null, окно покажет, как
 * поставить. Сам поиск не кэшируется: CLI могли поставить, пока IDE открыта, и следующая
 * попытка должна его увидеть.
 */
export const locateClaudeCli = async (configured = ''): Promise<ClaudeCli | null> => {
  const env = await loginShellEnv()
  // Путь, названный руками, - первым, но только если он отвечает как Claude Code.
  const named = configured ? (await checkCliPath(configured, env)).binary : null
  const binary =
    named ?? (await findCommand(CLAUDE_COMMAND, env)) ?? (await askShellFor(CLAUDE_COMMAND, env))

  if (!binary) return null

  return { binary, env, features: (await readFeatures(binary, env)) ?? parseCliFeatures('') }
}
