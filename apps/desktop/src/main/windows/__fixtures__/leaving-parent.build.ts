import { execFile } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

import { build } from 'vite'

import type { LeavingTask } from './leaving-parent'

const run = promisify(execFile)
const ROOT = resolve(import.meta.dirname, '../../../..')

/** Собрать родителя одним файлом: node без сборки не прочёл бы алиасы и импорты без расширения. */
export const buildLeavingParent = async (dir: string): Promise<string> => {
  await build({
    configFile: false,
    root: ROOT,
    logLevel: 'warn',
    resolve: { alias: { '@shared': resolve(ROOT, 'src/shared') } },
    build: {
      ssr: join(import.meta.dirname, 'leaving-parent.ts'),
      outDir: dir,
      target: 'node22',
      minify: false,
      rollupOptions: { output: { format: 'es', entryFileNames: 'parent.mjs' } },
    },
    ssr: { noExternal: true, target: 'node' },
  })

  return join(dir, 'parent.mjs')
}

/** Запустить родителя и дождаться, пока он уйдёт; ответ - номер процесса, который он оставил. */
export const leave = async (parent: string, dir: string, task: LeavingTask): Promise<number> => {
  const file = join(dir, 'task.json')

  await writeFile(file, JSON.stringify(task))

  const { stdout } = await run(process.execPath, [parent, file], { timeout: 90_000 })

  return Number(stdout)
}
