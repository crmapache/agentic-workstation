import { join, dirname, basename } from 'node:path'

import type { HarnessLevel } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from '../../scan/found-item'
import { tildeOf, readJson } from '../../scan/harness-files'
import { metaFlag } from '../../scan/harness-markdown'
import { ideItems } from '../../scan/ide-items'
import { ideSkillItems } from '../../scan/ide-skills'
import { instructionItems } from '../../scan/instruction-items'
import { mcpItems } from '../../scan/mcp-items'
import { skillItems } from '../../scan/skill-items'
import { PANEL_BRIEFING } from '../../../claude/cli/cli.constants'
import { projectSlug } from '../../../claude/history/transcript-paths'
import { MANAGED_DIR } from '../../../claude/settings/setting-layers'
import { ruleItems, agentItems, memoryItems, commandItems } from './claude-markdown'
import { pluginItems } from './claude-plugins'
import { settingsItems } from './claude-settings'

const INSTRUCTION_NAMES = ['CLAUDE.md', 'CLAUDE.local.md']

/** ~/.claude.json: при CLAUDE_CONFIG_DIR - внутри него, иначе в домашней папке. */
const claudeJsonOf = (context: ScanContext): string =>
  context.claudeHome === join(context.home, '.claude')
    ? join(context.home, '.claude.json')
    : join(context.claudeHome, '.claude.json')

/** Папки над проектом до корня: их CLAUDE.md Claude Code читает на старте вместе с проектным. */
const parentsOf = (path: string): string[] => {
  const parents: string[] = []

  for (let dir = dirname(path); dir !== dirname(dir); dir = dirname(dir)) parents.push(dir)

  return parents
}

const skillShelf = (level: HarnessLevel, dir: string, group: string) => ({
  provider: 'claude' as const,
  level,
  dir,
  group,
  commandOf: (name: string, meta: Record<string, unknown>) =>
    metaFlag(meta, 'user-invocable') === false ? null : `/${name}`,
  modelInvokes: (meta: Record<string, unknown>) =>
    metaFlag(meta, 'disable-model-invocation') !== true,
})

/** Общие уровни: политика организации, человек, его серверы MCP. */
const generalItems = async (context: ScanContext): Promise<FoundItem[]> => {
  const user = context.claudeHome
  const claudeJson = await readJson(claudeJsonOf(context))
  const mcpOff = { reason: 'ide-mcp' } as const
  const parts = await Promise.all([
    instructionItems({
      provider: 'claude',
      level: 'policy',
      file: join(MANAGED_DIR, 'CLAUDE.md'),
      label: 'Managed CLAUDE.md',
      trigger: { type: 'always' },
    }),
    instructionItems({
      provider: 'claude',
      level: 'user',
      file: join(user, 'CLAUDE.md'),
      label: '~/.claude/CLAUDE.md',
      trigger: { type: 'always' },
      imports: true,
    }),
    ruleItems({ level: 'user', dir: join(user, 'rules'), group: '~/.claude/rules' }, null),
    skillItems(skillShelf('user', join(user, 'skills'), '~/.claude/skills')),
    commandItems({ level: 'user', dir: join(user, 'commands'), group: '~/.claude/commands' }),
    agentItems({ level: 'user', dir: join(user, 'agents'), group: '~/.claude/agents' }),
    pluginItems(user, context.projectPath, context.home),
    settingsItems(user, context.projectPath, context.home),
  ])

  // Серверы MCP человека: CLI их читает, но в IDE их нет - только коннекторы (ADR 0029).
  const servers = [
    mcpItems({
      provider: 'claude',
      level: 'policy',
      label: 'managed-mcp.json',
      file: join(MANAGED_DIR, 'managed-mcp.json'),
      servers: (await readJson(join(MANAGED_DIR, 'managed-mcp.json')))['mcpServers'],
      inactive: mcpOff,
    }),
    mcpItems({
      provider: 'claude',
      level: 'user',
      label: '~/.claude.json',
      file: claudeJsonOf(context),
      servers: claudeJson['mcpServers'],
      inactive: mcpOff,
    }),
  ]

  return [
    ...parts.flat(),
    ...servers.flat(),
    ...ideItems(
      'claude',
      { text: PANEL_BRIEFING, how: 'appended to the system prompt' },
      context.connectors,
    ),
    ...(await ideSkillItems('claude', context)),
  ]
}

/** Проект: инструкции (свои, над проектом и в папках), правила, скиллы, агенты, команды, MCP, память. */
const projectItems = async (context: ScanContext, project: string): Promise<FoundItem[]> => {
  const files = await context.projectFiles()
  const claudeJson = await readJson(claudeJsonOf(context))
  const local = isRecord(claudeJson['projects']) ? claudeJson['projects'][project] : null
  const nested = files.filter(
    (path) => path.includes('/') && INSTRUCTION_NAMES.includes(basename(path)),
  )
  const own = [
    ['CLAUDE.md', 'CLAUDE.md'],
    ['.claude/CLAUDE.md', '.claude/CLAUDE.md'],
    ['CLAUDE.local.md', 'CLAUDE.local.md'],
  ]
  const parts = await Promise.all([
    ...own.map(([path = '', label = '']) =>
      instructionItems({
        provider: 'claude',
        level: 'project',
        file: join(project, path),
        label,
        trigger: { type: 'always' },
        imports: true,
      }),
    ),
    ...parentsOf(project).flatMap((dir) =>
      INSTRUCTION_NAMES.map((name) =>
        instructionItems({
          provider: 'claude',
          level: 'project',
          file: join(dir, name),
          label: tildeOf(join(dir, name), context.home),
          trigger: { type: 'always' },
        }),
      ),
    ),
    ...nested.map((path) =>
      instructionItems({
        provider: 'claude',
        level: 'folder',
        file: join(project, path),
        label: path,
        trigger: { type: 'folder', folder: dirname(path) },
      }),
    ),
    ruleItems(
      { level: 'project', dir: join(project, '.claude', 'rules'), group: '.claude/rules' },
      files,
    ),
    skillItems(skillShelf('project', join(project, '.claude', 'skills'), '.claude/skills')),
    commandItems({
      level: 'project',
      dir: join(project, '.claude', 'commands'),
      group: '.claude/commands',
    }),
    agentItems({
      level: 'project',
      dir: join(project, '.claude', 'agents'),
      group: '.claude/agents',
    }),
    readJson(join(project, '.mcp.json')).then((json) =>
      mcpItems({
        provider: 'claude',
        level: 'project',
        label: '.mcp.json',
        file: join(project, '.mcp.json'),
        servers: json['mcpServers'],
        inactive: { reason: 'ide-mcp' },
      }),
    ),
    Promise.resolve(
      mcpItems({
        provider: 'claude',
        level: 'project',
        label: '~/.claude.json (local)',
        file: claudeJsonOf(context),
        servers: isRecord(local) ? local['mcpServers'] : null,
        inactive: { reason: 'ide-mcp' },
      }),
    ),
    memoryItems(memoryDir(context, project), 'Auto memory'),
  ])

  return parts.flat()
}

const memoryDir = (context: ScanContext, project: string) =>
  join(context.claudeHome, 'projects', projectSlug(project), 'memory')

/**
 * Старшинство одноимённых у Claude Code (документация, «Skills, subagents, and MCP servers with
 * the same name»): скилл - политика, человек, проект, и скилл главнее команды; агент - политика,
 * проект, человек. Меньше - главнее; null - не перекрывается.
 */
const rank = (item: FoundItem): number | null => {
  const order: Partial<Record<HarnessLevel, number>> =
    item.kind === 'agent'
      ? { policy: 0, project: 1, folder: 1, user: 2 }
      : { policy: 0, user: 1, ide: 1, project: 2, folder: 2 }
  const place = order[item.level]

  if (
    place === undefined ||
    !(item.kind === 'skill' || item.kind === 'command' || item.kind === 'agent')
  ) {
    return null
  }

  return item.kind === 'command' ? place + 10 : place
}

const watch = (context: ScanContext): WatchSpec[] => {
  const user = context.claudeHome
  const project = context.projectPath
  const folders = ['rules', 'skills', 'agents', 'commands', 'hooks']

  return [
    {
      dir: MANAGED_DIR,
      recursive: false,
      names: ['CLAUDE.md', 'managed-settings.json', 'managed-mcp.json'],
    },
    {
      dir: user,
      recursive: false,
      names: ['CLAUDE.md', 'settings.json', '.claude.json', ...folders, 'plugins'],
    },
    { dir: context.home, recursive: false, names: ['.claude.json'] },
    { dir: join(user, 'plugins'), recursive: false, names: ['installed_plugins.json'] },
    ...folders.map((name) => ({ dir: join(user, name), recursive: true })),
    ...(project
      ? [
          {
            dir: project,
            recursive: false,
            names: ['CLAUDE.md', 'CLAUDE.local.md', '.mcp.json', '.claude'],
          },
          {
            dir: join(project, '.claude'),
            recursive: false,
            names: ['CLAUDE.md', 'settings.json', 'settings.local.json', ...folders],
          },
          ...folders.map((name) => ({ dir: join(project, '.claude', name), recursive: true })),
          { dir: memoryDir(context, project), recursive: false },
        ]
      : []),
  ]
}

/** Харнесс Claude Code (ADR 0185): что CLI читает с диска сам, и что ему даёт IDE. */
export const CLAUDE_SOURCE: HarnessSource = {
  provider: 'claude',
  scan: async (context) => [
    ...(await generalItems(context)),
    ...(context.projectPath ? await projectItems(context, context.projectPath) : []),
  ],
  watch,
  rank,
}
