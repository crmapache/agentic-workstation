import { cp, rm } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'

import { build } from 'vite'
import type { Plugin } from 'vite'

/** Сборки одной папки идут по очереди: параллельные rm и cp рвали бы друг друга. */
let placing: Promise<void> = Promise.resolve()

/**
 * Страница артефакта рядом с главным процессом (ADR 0278): `<out>/artifact-page/ide.html` и assets.
 * Отдаёт её фрейму главный процесс своим адресом, поэтому это не ещё один вход окна, а отдельная
 * сборка пакета artifact-kit - та же, что едет на публичный сервер.
 */
export const artifactPagePlugin = (root: string): Plugin => {
  let outRoot = resolve(root, 'out')
  const kit = resolve(root, '../../packages/artifact-kit')

  const place = async () => {
    await build({ root: kit, configFile: join(kit, 'vite.config.mjs'), logLevel: 'warn' })
    // Мост холста (ADR 0315) - обычным скриптом рядом: чистит папку только первая сборка.
    await build({ root: kit, configFile: join(kit, 'vite.bridge.config.mjs'), logLevel: 'warn' })
    const target = join(outRoot, 'artifact-page')
    await rm(target, { recursive: true, force: true })
    await cp(join(kit, 'dist'), target, {
      recursive: true,
      // Вход публичной страницы окну не нужен.
      filter: (path) => !path.endsWith('site.html'),
    })
  }

  return {
    name: 'agentic-workstation-artifact-page',
    apply: 'build',
    configResolved: (config) => {
      outRoot = dirname(resolve(config.root, config.build.outDir))
    },
    closeBundle: () => {
      placing = placing.then(place, place)

      return placing
    },
  }
}
