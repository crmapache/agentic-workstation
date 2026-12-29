import { readdir, realpath } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join, dirname, basename } from 'node:path'

import { IS_WINDOWS } from '../../platform'

/** Настоящая программа Codex: она сама, её помощники и папка, где лежит всё её. */
export type NativeCodex = { binary: string; programs: string[]; root: string }

const NAME = IS_WINDOWS ? 'codex.exe' : 'codex'

/** Папка bin пакета платформы: из npm `codex` - скрипт-обёртка, программа лежит в соседнем пакете. */
const packagedBin = async (script: string): Promise<string | null> => {
  try {
    const name = `@openai/codex-${process.platform}-${process.arch}/package.json`
    // У npm на Windows `codex.cmd` лежит рядом с node_modules, а пакет платформы бывает внутри самого
    // Codex: ищем от обёртки и от её пакета.
    const vendor = join(
      dirname(
        createRequire(script).resolve(name, {
          paths: [dirname(script), join(dirname(script), 'node_modules', '@openai', 'codex')],
        }),
      ),
      'vendor',
    )
    const [triple] = await readdir(vendor)

    return triple ? join(vendor, triple, 'bin') : null
  } catch {
    return null
  }
}

/**
 * Программа Codex за обёрткой. Песочнице нужны точные пути программ: обёртка запускала бы Node, а
 * с ним - и всё остальное. null - раскладка незнакомая, такой Codex гостю не поднимается.
 */
export const nativeCodex = async (command: string): Promise<NativeCodex | null> => {
  const real = await realpath(command).catch(() => null)

  if (!real) return null

  const bin = basename(real) === NAME ? dirname(real) : await packagedBin(real)
  const files = bin ? await readdir(bin).catch(() => []) : []

  if (!bin || !files.includes(NAME)) return null

  // Помощник режима кода - отдельной программой рядом; без него Codex отказывает своим инструментам.
  const programs = files.filter((file) => /^codex(-[a-z-]+)?(\.exe)?$/.test(file))

  return {
    binary: join(bin, NAME),
    programs: programs.map((file) => join(bin, file)),
    root: dirname(bin),
  }
}
