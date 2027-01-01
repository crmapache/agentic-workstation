import { join } from 'node:path'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from '../../scan/found-item'
import { tildeOf } from '../../scan/harness-files'
import { ideItems } from '../../scan/ide-items'
import { ideSkillItems } from '../../scan/ide-skills'
import { mcpItems } from '../../scan/mcp-items'
import { agentFileItems, agentTableItems } from './codex-agents'
import type { CodexSetup, CodexProject } from './codex-config'
import { tableAt, codexSetup, projectGateOf } from './codex-config'
import { codexHookItems } from './codex-hooks'
import { globalInstructionItems, projectInstructionItems } from './codex-instructions'
import { codexPluginItems } from './codex-plugins'
import { promptItems } from './codex-prompts'
import { ruleItems } from './codex-rules'
import { skillShelves, codexSkillItems } from './codex-skills'

/** Папки дома Codex, где лежит харнесс человека. */
const USER_FOLDERS = ['skills', 'agents', 'rules', 'prompts']

/** Человек: его AGENTS.md, агенты, правила команд, промпты, серверы MCP и плагины. */
const userItems = async (setup: CodexSetup): Promise<FoundItem[]> => {
  const { home, codexHome, user } = setup
  const configFile = join(codexHome, 'config.toml')
  const configLabel = tildeOf(configFile, home)
  const parts = await Promise.all([
    globalInstructionItems(setup),
    agentFileItems({
      level: 'user',
      dir: join(codexHome, 'agents'),
      group: tildeOf(join(codexHome, 'agents'), home),
      inactive: null,
    }),
    agentTableItems({
      level: 'user',
      config: user,
      file: configFile,
      label: configLabel,
      home,
      inactive: null,
    }),
    ruleItems({
      level: 'user',
      dir: join(codexHome, 'rules'),
      group: tildeOf(join(codexHome, 'rules'), home),
      inactive: null,
    }),
    promptItems(codexHome, home),
    codexPluginItems(setup),
  ])

  return [
    ...parts.flat(),
    // Серверы человека IDE выключает и отдаёт Codex свои коннекторы (ADR 0029).
    ...mcpItems({
      provider: 'codex',
      level: 'user',
      label: configLabel,
      file: configFile,
      servers: tableAt(user, 'mcp_servers'),
      inactive: { reason: 'ide-mcp' },
    }),
  ]
}

/**
 * Проект: инструкции от корня до проекта и `.codex/` - агенты, правила, роли и серверы MCP его
 * настроек. Всё из `.codex/` Codex читает только в проекте, которому человек доверяет.
 */
const projectItems = async (setup: CodexSetup, project: CodexProject): Promise<FoundItem[]> => {
  const dir = join(project.path, '.codex')
  const configFile = join(dir, 'config.toml')
  const inactive = projectGateOf(setup)
  const parts = await Promise.all([
    projectInstructionItems(setup, project),
    agentFileItems({
      level: 'project',
      dir: join(dir, 'agents'),
      group: '.codex/agents',
      inactive,
    }),
    agentTableItems({
      level: 'project',
      config: project.config,
      file: configFile,
      label: '.codex/config.toml',
      home: setup.home,
      inactive,
    }),
    ruleItems({ level: 'project', dir: join(dir, 'rules'), group: '.codex/rules', inactive }),
  ])

  return [
    ...parts.flat(),
    ...mcpItems({
      provider: 'codex',
      level: 'project',
      label: '.codex/config.toml',
      file: configFile,
      servers: tableAt(project.config, 'mcp_servers'),
      inactive,
    }),
  ]
}

const scan = async (context: ScanContext): Promise<FoundItem[]> => {
  const setup = await codexSetup(context)
  const parts = await Promise.all([
    userItems(setup),
    ...skillShelves(setup).map((shelf) => codexSkillItems(setup, shelf)),
    codexHookItems(setup),
    setup.project ? projectItems(setup, setup.project) : [],
  ])

  return [
    ...parts.flat(),
    // IDE дописывает Codex к указаниям разработчика только пояс и время человека.
    ...ideItems('codex', { text: '', how: 'developer instructions' }, context.connectors),
    ...(await ideSkillItems('codex', context)),
  ]
}

const watch = (context: ScanContext): WatchSpec[] => {
  const { codexHome, home, projectPath: project } = context

  return [
    {
      dir: codexHome,
      recursive: false,
      names: ['AGENTS.md', 'AGENTS.override.md', 'config.toml', 'hooks.json', ...USER_FOLDERS],
    },
    ...USER_FOLDERS.map((name) => ({ dir: join(codexHome, name), recursive: true })),
    { dir: join(home, '.agents', 'skills'), recursive: true },
    ...(project
      ? [
          {
            dir: project,
            recursive: false,
            names: ['AGENTS.md', 'AGENTS.override.md', '.codex', '.agents'],
          },
          { dir: join(project, '.codex'), recursive: true },
          { dir: join(project, '.agents', 'skills'), recursive: true },
        ]
      : []),
  ]
}

/**
 * Харнесс Codex (ADR 0185): что CLI читает с диска сам и что ему даёт IDE. Старшинства
 * одноимённых нет: Codex держит одноимённые скиллы рядом и показывает оба.
 */
export const CODEX_SOURCE: HarnessSource = { provider: 'codex', scan, watch }
