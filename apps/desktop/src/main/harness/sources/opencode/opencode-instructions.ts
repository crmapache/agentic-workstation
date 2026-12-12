import { join, dirname, basename, relative } from 'node:path'

import type { FoundItem, ScanContext } from '../../scan/found-item'
import { isFile, tildeOf } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import type { ConfigFile } from './opencode-config'
import { instructionFiles } from './opencode-config'
import { chainOf, globalOf, IDE_HOME, GLOBAL_LABEL, PERSONAL_LABEL } from './opencode-places'

/** Файл инструкций папки: AGENTS.md, а CLAUDE.md - только без AGENTS.md рядом. */
const instructionFileOf = async (dir: string): Promise<string | null> => {
  for (const name of ['AGENTS.md', 'CLAUDE.md']) {
    if (await isFile(join(dir, name))) return join(dir, name)
  }

  return null
}

/** AGENTS.md и CLAUDE.md вложенных папок проекта (CLAUDE.md с AGENTS.md рядом - мимо). */
const nestedFiles = async (context: ScanContext): Promise<string[]> => {
  const files = (await context.projectFiles()).filter((path) => path.includes('/'))
  const agents = new Set(files.filter((path) => basename(path) === 'AGENTS.md'))

  return files.filter(
    (path) =>
      basename(path) === 'AGENTS.md' ||
      (basename(path) === 'CLAUDE.md' && !agents.has(join(dirname(path), 'AGENTS.md'))),
  )
}

/** Проект: файлы папок от проекта до `~` копятся; вложенные папки - когда OpenCode читает файл в них. */
const projectInstructions = async (context: ScanContext, project: string): Promise<FoundItem[]> => {
  const chainFiles = await Promise.all(chainOf(project, context.home).map(instructionFileOf))
  const parts = await Promise.all([
    ...chainFiles.map((file) =>
      file
        ? instructionItems({
            provider: 'opencode',
            level: 'project',
            file,
            label: dirname(file) === project ? basename(file) : tildeOf(file, context.home),
            trigger: { type: 'always' },
          })
        : Promise.resolve([]),
    ),
    ...(await nestedFiles(context)).map((path) =>
      instructionItems({
        provider: 'opencode',
        level: 'folder',
        file: join(project, path),
        label: path,
        trigger: { type: 'folder', folder: dirname(path) },
      }),
    ),
  ])

  return parts.flat()
}

/**
 * Инструкции: глобальная - первая из `<global>/AGENTS.md` и `~/.claude/CLAUDE.md` (в IDE своя
 * глобальная папка обычно пуста, и это CLAUDE.md человека), AGENTS.md человека в IDE не
 * читается, дальше - проект.
 */
export const instructionsOf = async (context: ScanContext): Promise<FoundItem[]> => {
  const ideAgents = join(globalOf(context), 'AGENTS.md')
  const hasIdeAgents = await isFile(ideAgents)
  const parts = await Promise.all([
    instructionItems({
      provider: 'opencode',
      level: 'ide',
      file: ideAgents,
      label: `${GLOBAL_LABEL}/AGENTS.md`,
      trigger: { type: 'always' },
    }),
    instructionItems({
      provider: 'opencode',
      level: 'user',
      file: join(context.home, '.claude', 'CLAUDE.md'),
      label: '~/.claude/CLAUDE.md',
      trigger: { type: 'always' },
      inactive: hasIdeAgents ? { reason: 'shadowed', by: 'ide' } : null,
    }),
    instructionItems({
      provider: 'opencode',
      level: 'user',
      file: join(context.home, '.config', 'opencode', 'AGENTS.md'),
      label: `${PERSONAL_LABEL}/AGENTS.md`,
      trigger: { type: 'always' },
      inactive: IDE_HOME,
    }),
    context.projectPath ? projectInstructions(context, context.projectPath) : Promise.resolve([]),
  ])

  return parts.flat()
}

/**
 * Файлы поля `instructions` конфигов - инструкциями уровня конфига: у проекта пути и маски - от
 * его корня, у глобальных конфигов - от их папки.
 */
export const configInstructions = async (
  context: ScanContext,
  configs: readonly ConfigFile[],
): Promise<FoundItem[]> => {
  const project = context.projectPath
  const projectFiles = project ? await context.projectFiles() : null
  const parts = await Promise.all(
    configs.flatMap((config) => {
      const own = config.level === 'project' && project !== null
      const base = own ? project : dirname(config.file)

      return instructionFiles(config, base, context.home, own ? projectFiles : null).map((file) =>
        instructionItems({
          provider: 'opencode',
          level: config.level,
          file,
          label:
            own && file.startsWith(`${project}/`)
              ? relative(project, file)
              : tildeOf(file, context.home),
          trigger: { type: 'always' },
          inactive: config.inactive,
        }),
      )
    }),
  )

  return parts.flat()
}
