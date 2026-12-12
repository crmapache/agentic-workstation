import { join } from 'node:path'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { readJson, readText, folderNames } from '../../scan/harness-files'
import { metaFlag } from '../../scan/harness-markdown'
import { hookItems } from '../../scan/hook-items'
import { mcpItems } from '../../scan/mcp-items'
import { skillItems } from '../../scan/skill-items'
import { visiblePlugins } from '../../../claude/composer/command-shelves'
import type { VisiblePlugin } from '../../../claude/composer/command-shelves'
import { agentItems, commandItems } from './claude-markdown'

const manifestOf = (plugin: VisiblePlugin) =>
  readJson(join(plugin.installPath, '.claude-plugin', 'plugin.json'))

/** Сам плагин: что он такое и что в нём есть, - а выключенный только им и виден. */
const pluginItem = async (plugin: VisiblePlugin, parts: readonly string[]): Promise<FoundItem> => {
  const manifest = await manifestOf(plugin)
  const description = typeof manifest['description'] === 'string' ? manifest['description'] : ''
  const readme = (await readText(join(plugin.installPath, 'README.md'))) ?? ''

  return foundItem({
    provider: 'claude',
    level: 'plugin',
    kind: 'plugin',
    name: plugin.id,
    group: plugin.name,
    file: join(plugin.installPath, '.claude-plugin', 'plugin.json'),
    trigger: { type: 'settings' },
    rawDescription: description,
    inactive: plugin.enabled ? null : { reason: 'disabled' },
    content: [
      `Claude Code plugin ${plugin.id}`,
      JSON.stringify(manifest, null, 2),
      parts.length ? `Contains: ${parts.join(', ')}` : '',
      readme.slice(0, 4000),
    ]
      .filter(Boolean)
      .join('\n\n'),
  })
}

/** Части включённого плагина: скиллы, команды, агенты, хуки и MCP под его именем. */
const pluginParts = async (plugin: VisiblePlugin, home: string): Promise<FoundItem[]> => {
  const root = plugin.installPath
  const group = plugin.name
  const prefix = `${plugin.name}:`
  const shelf = { level: 'plugin' as const, group, prefix }
  const hooksFile = join(root, 'hooks', 'hooks.json')
  const mcpFile = join(root, '.mcp.json')
  const [skills, commands, agents, hooks, mcp] = await Promise.all([
    skillItems({
      provider: 'claude',
      level: 'plugin',
      dir: join(root, 'skills'),
      group,
      commandOf: (name) => `/${prefix}${name}`,
      modelInvokes: (meta) => metaFlag(meta, 'disable-model-invocation') !== true,
    }),
    commandItems({ ...shelf, dir: join(root, 'commands') }),
    agentItems({ ...shelf, dir: join(root, 'agents') }),
    readJson(hooksFile).then((json) =>
      hookItems({
        provider: 'claude',
        level: 'plugin',
        label: group,
        file: hooksFile,
        hooks: json['hooks'],
        vars: { HOME: home, CLAUDE_PLUGIN_ROOT: root },
      }),
    ),
    readJson(mcpFile).then((json) =>
      mcpItems({
        provider: 'claude',
        level: 'plugin',
        label: group,
        file: mcpFile,
        servers: json['mcpServers'] ?? json,
        inactive: { reason: 'ide-mcp' },
      }),
    ),
  ])

  // Скилл плагина зовут с приставкой: имя в списке - тоже с ней, как в «/».
  return [
    ...skills.map((item) => ({ ...item, name: `${prefix}${item.name}`, slot: null })),
    ...commands,
    ...agents,
    ...hooks,
    ...mcp,
  ]
}

/** Плагины Claude Code, видимые в проекте, и всё, что включённые из них добавляют. */
export const pluginItems = async (
  claudeHome: string,
  projectPath: string | null,
  home: string,
): Promise<FoundItem[]> => {
  const plugins = await visiblePlugins(projectPath, claudeHome)
  const items = await Promise.all(
    plugins.map(async (plugin) => {
      const parts = plugin.enabled ? await pluginParts(plugin, home) : []
      const folders = await folderNames(plugin.installPath)

      return [
        await pluginItem(
          plugin,
          parts.length ? parts.map((part) => `${part.kind} ${part.name}`) : folders,
        ),
        ...parts,
      ]
    }),
  )

  return items.flat()
}
