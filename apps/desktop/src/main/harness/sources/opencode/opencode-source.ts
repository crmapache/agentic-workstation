import { join } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from '../../scan/found-item'
import { ideItems } from '../../scan/ide-items'
import type { ConfigFile } from './opencode-config'
import { configItems, readConfigs } from './opencode-config'
import { instructionsOf, configInstructions } from './opencode-instructions'
import type { OpenCodeShelf } from './opencode-markdown'
import { agentItems, commandItems, openCodeSkills, pluginFileItems } from './opencode-markdown'
import {
  chainOf,
  globalOf,
  IDE_HOME,
  personalOf,
  GLOBAL_LABEL,
  PERSONAL_LABEL,
} from './opencode-places'

const configNames = (dir: string, label: string, names: readonly string[]) =>
  names.map((name) => ({ file: join(dir, name), label: `${label}/${name}` }))

const GLOBAL_CONFIGS = ['config.json', 'opencode.json', 'opencode.jsonc']

const PROJECT_CONFIGS = [
  'opencode.json',
  'opencode.jsonc',
  '.opencode/opencode.json',
  '.opencode/opencode.jsonc',
]

/** Конфиги: свой глобальный IDE, человека (в IDE не читается) и проекта. */
const configsOf = async (context: ScanContext): Promise<ConfigFile[]> => {
  const project = context.projectPath
  const lists = await Promise.all([
    readConfigs(configNames(globalOf(context), GLOBAL_LABEL, GLOBAL_CONFIGS), 'ide', null),
    readConfigs(configNames(personalOf(context), PERSONAL_LABEL, GLOBAL_CONFIGS), 'user', IDE_HOME),
    project
      ? readConfigs(
          PROJECT_CONFIGS.map((name) => ({ file: join(project, name), label: name })),
          'project',
          null,
        )
      : Promise.resolve([]),
  ])

  return lists.flat()
}

/**
 * Скиллы по порядку OpenCode - поздний перекрывает ранний: Claude человека и проекта, общие
 * `.agents` человека и проекта, глобальная папка OpenCode, `.opencode` проекта. Подпись папки -
 * ключ старшинства (rank): скилл, который IDE сама кладёт к человеку, - уровень IDE, а место в
 * этом порядке у него - его папки.
 */
const SKILL_ORDER = [
  '~/.claude/skills',
  '.claude/skills',
  '~/.agents/skills',
  '.agents/skills',
  `${GLOBAL_LABEL}/skill`,
  `${GLOBAL_LABEL}/skills`,
  '.opencode/skill',
  '.opencode/skills',
]

const skillsOf = (context: ScanContext): Promise<FoundItem[]>[] => {
  const { home, projectPath: project } = context
  const shelf = (
    level: HarnessLevel,
    dir: string,
    group: string,
    inactive: HarnessInactive | null = null,
  ) => openCodeSkills(level, dir, group, inactive)

  return [
    shelf('user', join(home, '.claude', 'skills'), '~/.claude/skills'),
    shelf('user', join(home, '.agents', 'skills'), '~/.agents/skills'),
    ...['skill', 'skills'].flatMap((name) => [
      shelf('ide', join(globalOf(context), name), `${GLOBAL_LABEL}/${name}`),
      shelf('user', join(personalOf(context), name), `${PERSONAL_LABEL}/${name}`, IDE_HOME),
    ]),
    ...(project
      ? ['.claude/skills', '.agents/skills', '.opencode/skill', '.opencode/skills'].map((path) =>
          shelf('project', join(project, path), path),
        )
      : []),
  ]
}

/** Папки агентов, команд и плагинов: глобальная IDE, человека и `.opencode` проекта. */
const shelvesOf = (context: ScanContext): OpenCodeShelf[] => [
  { level: 'ide', dir: globalOf(context), label: GLOBAL_LABEL, inactive: null },
  { level: 'user', dir: personalOf(context), label: PERSONAL_LABEL, inactive: IDE_HOME },
  ...(context.projectPath
    ? [
        {
          level: 'project' as const,
          dir: join(context.projectPath, '.opencode'),
          label: '.opencode',
          inactive: null,
        },
      ]
    : []),
]

const scan = async (context: ScanContext): Promise<FoundItem[]> => {
  const configs = await configsOf(context)
  const parts = await Promise.all([
    instructionsOf(context),
    configInstructions(context, configs),
    ...skillsOf(context),
    ...shelvesOf(context).flatMap((shelf) => [
      agentItems(shelf),
      commandItems(shelf),
      pluginFileItems(shelf),
    ]),
  ])

  return [
    ...parts.flat(),
    ...configs.flatMap(configItems),
    // Своих указаний процессу IDE не даёт: только пояс человека указанием сессии.
    ...ideItems('opencode', { text: '', how: 'session instructions' }, context.connectors),
  ]
}

/**
 * Старшинство одноимённых: скилл - по порядку папок OpenCode (поздний главнее), агент и
 * команда - проект главнее глобальной папки.
 */
const rank = (item: FoundItem): number | null => {
  if (item.kind === 'skill') {
    const place = SKILL_ORDER.indexOf(item.group ?? '')

    return place < 0 ? null : SKILL_ORDER.length - place
  }

  if (item.kind !== 'agent' && item.kind !== 'command') return null

  return item.level === 'project' ? 0 : item.level === 'ide' ? 1 : null
}

const PROJECT_NAMES = [
  'AGENTS.md',
  'CLAUDE.md',
  'opencode.json',
  'opencode.jsonc',
  '.opencode',
  '.agents',
  '.claude',
]

const watch = (context: ScanContext): WatchSpec[] => {
  const { home, projectPath: project } = context

  return [
    ...(project
      ? [
          { dir: project, recursive: false, names: PROJECT_NAMES },
          { dir: join(project, '.opencode'), recursive: true },
          { dir: join(project, '.agents', 'skills'), recursive: true },
          { dir: join(project, '.claude', 'skills'), recursive: true },
          ...chainOf(project, home)
            .slice(1)
            .map((dir) => ({ dir, recursive: false, names: ['AGENTS.md', 'CLAUDE.md'] })),
        ]
      : []),
    { dir: join(home, '.claude'), recursive: false, names: ['CLAUDE.md', 'skills'] },
    { dir: join(home, '.claude', 'skills'), recursive: true },
    { dir: join(home, '.agents', 'skills'), recursive: true },
    { dir: personalOf(context), recursive: true },
    { dir: globalOf(context), recursive: true },
  ]
}

/**
 * Харнесс OpenCode 2.3 (ADR 0185) так, как его поднимает IDE: своя глобальная папка вместо
 * `~/.config/opencode` человека, а `~/.claude` и `~/.agents` OpenCode читает и в IDE.
 */
export const OPENCODE_SOURCE: HarnessSource = { provider: 'opencode', scan, watch, rank }
