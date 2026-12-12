import { readdir } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'

import type { HarnessLevel, HarnessTrigger } from '@shared/harness'

import type { FoundItem, ScanContext } from '../../scan/found-item'
import { isFile, tildeOf, readText } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import { IDE_HOME, IDE_LABEL, personalOf, PERSONAL_LABEL, projectChainOf } from './kimi-places'

/** Сверх этого Kimi предупреждает, что AGENTS.md вместе слишком велики (байты, Kimi 2.7). */
const AGENTS_MD_MAX = 32_768

/** Имена AGENTS.md в папке: Kimi берёт первое найденное. */
const PLAIN_NAMES = ['AGENTS.md', 'agents.md']

/**
 * Файл AGENTS.md папки под его настоящим именем. Файловые системы мака и Windows не различают
 * регистр: `agents.md` Kimi найдёт и по имени AGENTS.md, а подпись должна быть та, что на диске.
 */
const firstFile = async (dir: string): Promise<string | null> => {
  const names: string[] = await readdir(dir).catch(() => [])
  const name =
    PLAIN_NAMES.find((plain) => names.includes(plain)) ??
    names.find((entry) => entry.toLowerCase() === 'agents.md')

  return name && (await isFile(join(dir, name))) ? join(dir, name) : null
}

/** Файл, который Kimi кладёт в контекст на старте. */
type Loaded = { level: HarnessLevel; file: string; label: string }

/**
 * Файлы, которые Kimi собирает на старте, по его порядку: своя папка IDE, общий `~/.agents`,
 * потом папки от корня git до проекта - `.kimi-code/AGENTS.md` и AGENTS.md (или agents.md).
 */
const loadedFiles = async (context: ScanContext, kimiHome: string): Promise<Loaded[]> => {
  const { home, projectPath: project } = context
  const generic = await firstFile(join(home, '.agents'))
  const chain = project ? await projectChainOf(project) : []
  const projectFiles = await Promise.all(
    chain.map(async (dir) => [join(dir, '.kimi-code', 'AGENTS.md'), await firstFile(dir)]),
  )
  const labelOf = (file: string) =>
    project && file.startsWith(`${project}/`) ? file.slice(project.length + 1) : tildeOf(file, home)

  return [
    { level: 'ide', file: join(kimiHome, 'AGENTS.md'), label: `${IDE_LABEL}/AGENTS.md` },
    ...(generic ? [{ level: 'user' as const, file: generic, label: tildeOf(generic, home) }] : []),
    ...projectFiles
      .flat()
      .filter((file): file is string => file !== null)
      .map((file) => ({ level: 'project' as const, file, label: labelOf(file) })),
  ]
}

/**
 * AGENTS.md вложенных папок проекта: на старте их нет, Kimi напоминает о них модели, когда
 * чтение или команда задевают папку.
 */
const nestedFiles = (files: readonly string[]): { path: string; folder: string }[] => {
  const present = new Set(files)

  return files.flatMap((path) => {
    if (path.endsWith('/.kimi-code/AGENTS.md')) {
      return [{ path, folder: path.slice(0, -'/.kimi-code/AGENTS.md'.length) }]
    }

    const folder = dirname(path)
    const plain = PLAIN_NAMES.includes(basename(path))
    const shadowed = basename(path) === 'agents.md' && present.has(join(folder, 'AGENTS.md'))

    return plain && !shadowed && folder !== '.' && basename(folder) !== '.kimi-code'
      ? [{ path, folder }]
      : []
  })
}

/**
 * Инструкции Kimi: что он собирает на старте (длиннее 32 KB вместе - его предупреждение у
 * каждого файла), AGENTS.md человека в `~/.kimi-code` (в IDE не читается) и вложенные папки.
 */
export const instructionsOf = async (
  context: ScanContext,
  kimiHome: string,
): Promise<FoundItem[]> => {
  const always: HarnessTrigger = { type: 'always' }
  const loaded = await loadedFiles(context, kimiHome)
  const texts = await Promise.all(loaded.map((one) => readText(one.file)))
  const total = texts.reduce((sum, text) => sum + Buffer.byteLength(text?.trim() ?? '', 'utf8'), 0)
  const project = context.projectPath
  const nested = project ? nestedFiles(await context.projectFiles()) : []
  const parts = await Promise.all([
    ...loaded.map(async (one) => {
      const items = await instructionItems({ provider: 'kimi', ...one, trigger: always })

      if (total > AGENTS_MD_MAX) items[0]?.notes.push({ type: 'over-limit', limit: AGENTS_MD_MAX })

      return items
    }),
    instructionItems({
      provider: 'kimi',
      level: 'user',
      file: join(personalOf(context), 'AGENTS.md'),
      label: `${PERSONAL_LABEL}/AGENTS.md`,
      trigger: always,
      inactive: IDE_HOME,
    }),
    ...nested.map(({ path, folder }) =>
      instructionItems({
        provider: 'kimi',
        level: 'folder',
        file: join(project ?? '', path),
        label: path,
        trigger: { type: 'folder', folder },
      }),
    ),
  ])

  return parts.flat()
}
