import { join } from 'node:path'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from '../../scan/found-item'
import { ideItems } from '../../scan/ide-items'
import type { KimiPlace } from './kimi-config'
import { kimiMcpItems, kimiHookItems, kimiAgentItems, localSettingsItems } from './kimi-config'
import { instructionsOf } from './kimi-instructions'
import {
  IDE_HOME,
  IDE_LABEL,
  UNTRUSTED,
  kimiLaunch,
  personalOf,
  PERSONAL_LABEL,
} from './kimi-places'
import { kimiSkills } from './kimi-skills'

/**
 * Старшинство одноимённых по подписи папки (меньше - главнее): проект, потом человек - своя папка
 * IDE (у Kimi это его папка человека) раньше общей `~/.agents`. Встроенные скиллы Kimi зашиты в
 * программу - на диске их нет.
 */
const SKILL_ORDER = [
  '.kimi-code/skills',
  '.agents/skills',
  `${IDE_LABEL}/skills`,
  '~/.agents/skills',
]

const AGENT_ORDER = [
  '.kimi-code/agents',
  '.agents/agents',
  `${IDE_LABEL}/agents`,
  '~/.agents/agents',
]

/** Скиллы или агенты по местам: проект, своя папка IDE, общая `~/.agents`, папка человека. */
const placesOf = (
  context: ScanContext,
  kimiHome: string,
  folder: 'skills' | 'agents',
): KimiPlace[] => {
  const project = context.projectPath

  return [
    ...(project
      ? ['.kimi-code', '.agents'].map((root) => ({
          level: 'project' as const,
          path: join(project, root, folder),
          label: `${root}/${folder}`,
          inactive: null,
        }))
      : []),
    { level: 'ide', path: join(kimiHome, folder), label: `${IDE_LABEL}/${folder}`, inactive: null },
    {
      level: 'user',
      path: join(context.home, '.agents', folder),
      label: `~/.agents/${folder}`,
      inactive: null,
    },
    {
      level: 'user',
      path: join(personalOf(context), folder),
      label: `${PERSONAL_LABEL}/${folder}`,
      inactive: IDE_HOME,
    },
  ]
}

/** Серверы MCP: своя папка IDE, человека (в IDE не читается) и проекта (папке нет доверия). */
const mcpPlaces = (context: ScanContext, kimiHome: string): KimiPlace[] => {
  const project = context.projectPath

  return [
    {
      level: 'ide',
      path: join(kimiHome, 'mcp.json'),
      label: `${IDE_LABEL}/mcp.json`,
      inactive: null,
    },
    {
      level: 'user',
      path: join(personalOf(context), 'mcp.json'),
      label: `${PERSONAL_LABEL}/mcp.json`,
      inactive: IDE_HOME,
    },
    ...(project
      ? ['.mcp.json', '.kimi-code/mcp.json'].map((path) => ({
          level: 'project' as const,
          path: join(project, path),
          label: path,
          inactive: UNTRUSTED,
        }))
      : []),
  ]
}

const scan = async (context: ScanContext): Promise<FoundItem[]> => {
  const { kimiHome, briefing } = kimiLaunch(context)
  const project = context.projectPath
  const parts = await Promise.all([
    instructionsOf(context, kimiHome),
    ...placesOf(context, kimiHome, 'skills').map(kimiSkills),
    // Свой профиль `agent.md` IDE пишет в папку агентов Kimi - это указания IDE, а не субагент.
    ...placesOf(context, kimiHome, 'agents').map((place) =>
      kimiAgentItems(place, place.level === 'ide' ? ['agent'] : []),
    ),
    kimiHookItems(
      {
        level: 'ide',
        path: join(kimiHome, 'config.toml'),
        label: `${IDE_LABEL}/config.toml`,
        inactive: null,
      },
      context.home,
    ),
    kimiHookItems(
      {
        level: 'user',
        path: join(personalOf(context), 'config.toml'),
        label: `${PERSONAL_LABEL}/config.toml`,
        inactive: IDE_HOME,
      },
      context.home,
    ),
    ...mcpPlaces(context, kimiHome).map(kimiMcpItems),
    project
      ? localSettingsItems({
          level: 'project',
          path: join(project, '.kimi-code', 'local.toml'),
          label: '.kimi-code/local.toml',
          inactive: UNTRUSTED,
        })
      : Promise.resolve([]),
  ])

  return [
    ...parts.flat(),
    ...ideItems('kimi', { text: briefing, how: 'agent profile file' }, context.connectors),
  ]
}

/** Старшинство одноимённых скиллов и агентов - по месту папки в порядке Kimi. */
const rank = (item: FoundItem): number | null => {
  const order = item.kind === 'skill' ? SKILL_ORDER : item.kind === 'agent' ? AGENT_ORDER : null
  const place = order ? order.indexOf(item.group ?? '') : -1

  return place < 0 ? null : place
}

const HOME_NAMES = ['AGENTS.md', 'skills', 'agents', 'config.toml', 'mcp.json']

/**
 * Слежение: своя папка IDE, общая `~/.agents`, папка человека и проект. Папки между проектом и
 * корнем git меняются редко - их заметит следующее открытие вида.
 */
const watch = (context: ScanContext): WatchSpec[] => {
  const { kimiHome } = kimiLaunch(context)
  const project = context.projectPath
  const general = (dir: string, names: readonly string[]): WatchSpec[] => [
    { dir, recursive: false, names },
    { dir: join(dir, 'skills'), recursive: true },
    { dir: join(dir, 'agents'), recursive: true },
  ]

  return [
    ...general(kimiHome, HOME_NAMES),
    ...general(personalOf(context), HOME_NAMES),
    ...general(join(context.home, '.agents'), ['AGENTS.md', 'agents.md', 'skills', 'agents']),
    ...(project
      ? [
          {
            dir: project,
            recursive: false,
            names: ['AGENTS.md', 'agents.md', '.kimi-code', '.agents', '.mcp.json'],
          },
          { dir: join(project, '.kimi-code'), recursive: true },
          { dir: join(project, '.agents'), recursive: true },
        ]
      : []),
  ]
}

/**
 * Харнесс Kimi Code CLI 2.7 (ADR 0185) так, как его поднимает IDE: своя папка `KIMI_CODE_HOME`
 * вместо `~/.kimi-code` человека, папке проекта доверия нет.
 */
export const KIMI_SOURCE: HarnessSource = { provider: 'kimi', scan, watch, rank }
