import { join, resolve } from 'node:path'

import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { readJson, readText, folderNames } from '../../scan/harness-files'
import { hookItems } from '../../scan/hook-items'
import { mcpItems } from '../../scan/mcp-items'
import type { Toml, CodexSetup } from './codex-config'
import { textOf, tableAt, hooksOffOf } from './codex-config'
import { hookVarsOf } from './codex-hooks'
import { codexSkillItems } from './codex-skills'

/** Плагин из `[plugins."<имя>@<магазин>"]` настроек человека. */
type CodexPlugin = { id: string; name: string; marketplace: string; enabled: boolean }

/** Установленный плагин: папка версии и манифест; не установлен - только запись в настройках. */
type Installed = { root: string; manifestFile: string; manifest: Toml }

const pluginsOf = (setup: CodexSetup): CodexPlugin[] =>
  Object.entries(tableAt(setup.user, 'plugins')).flatMap(([id, value]) => {
    const at = id.lastIndexOf('@')

    return at > 0 && isRecord(value)
      ? [
          {
            id,
            name: id.slice(0, at),
            marketplace: id.slice(at + 1),
            enabled: value['enabled'] !== false,
          },
        ]
      : []
  })

const cacheOf = (setup: CodexSetup, plugin: CodexPlugin): string =>
  join(setup.codexHome, 'plugins', 'cache', plugin.marketplace, plugin.name)

/** Папка версии: `latest`, если есть, иначе самая новая по номеру. */
const installedOf = async (setup: CodexSetup, plugin: CodexPlugin): Promise<Installed | null> => {
  const cache = cacheOf(setup, plugin)
  const versions = await folderNames(cache)
  const version = versions.includes('latest')
    ? 'latest'
    : versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]

  if (!version) return null

  const root = join(cache, version)
  const manifestFile = join(root, '.codex-plugin', 'plugin.json')

  return { root, manifestFile, manifest: await readJson(manifestFile) }
}

/**
 * Блоки хуков плагина: `hooks` манифеста - путь к файлу, сам блок или список того и другого;
 * нет поля - `hooks/hooks.json`, как у плагинов Claude Code, с которых формат взят.
 */
const hookBlocksOf = async (plugin: Installed): Promise<{ file: string; hooks: unknown }[]> => {
  const field = plugin.manifest['hooks'] ?? 'hooks/hooks.json'

  return Promise.all(
    (Array.isArray(field) ? field : [field]).map(async (entry: unknown) => {
      if (typeof entry !== 'string') {
        const hooks = isRecord(entry) && isRecord(entry['hooks']) ? entry['hooks'] : entry

        return { file: plugin.manifestFile, hooks }
      }

      const file = resolve(plugin.root, entry)
      const json = await readJson(file)

      return { file, hooks: json['hooks'] ?? json }
    }),
  )
}

/** Серверы MCP плагина: `mcpServers` - путь к файлу или сами серверы; нет поля - `.mcp.json`. */
const mcpOf = async (plugin: Installed): Promise<{ file: string; servers: unknown }> => {
  const field = plugin.manifest['mcpServers'] ?? '.mcp.json'

  if (typeof field !== 'string') {
    const servers = isRecord(field) && isRecord(field['mcpServers']) ? field['mcpServers'] : field

    return { file: plugin.manifestFile, servers }
  }

  const file = resolve(plugin.root, field)
  const json = await readJson(file)

  return { file, servers: json['mcpServers'] ?? json }
}

/** Части включённого плагина: скиллы `<плагин>:<скилл>`, хуки и серверы MCP. */
const pluginParts = async (
  setup: CodexSetup,
  plugin: Installed,
  name: string,
  group: string,
): Promise<FoundItem[]> => {
  const skillsField = plugin.manifest['skills']
  const off = hooksOffOf(setup)
  const [skills, blocks, mcp] = await Promise.all([
    codexSkillItems(setup, {
      level: 'plugin',
      dir: resolve(plugin.root, typeof skillsField === 'string' ? skillsField : 'skills'),
      group,
      prefix: `${name}:`,
    }),
    hookBlocksOf(plugin),
    mcpOf(plugin),
  ])
  const hooks = await Promise.all(
    blocks.map((block) =>
      hookItems({
        provider: 'codex',
        level: 'plugin',
        label: group,
        file: block.file,
        hooks: block.hooks,
        vars: hookVarsOf(setup),
        inactiveOf: () => (off ? { reason: 'disabled' } : null),
      }),
    ),
  )

  return [
    ...skills,
    ...hooks.flat(),
    // Свои серверы MCP Codex в IDE не получает: IDE отдаёт только коннекторы (ADR 0029).
    ...mcpItems({
      provider: 'codex',
      level: 'plugin',
      label: group,
      file: mcp.file,
      servers: mcp.servers,
      inactive: { reason: 'ide-mcp' },
    }),
  ]
}

const pluginItem = async (setup: CodexSetup, plugin: CodexPlugin): Promise<FoundItem[]> => {
  const installed = await installedOf(setup, plugin)
  const manifest = installed?.manifest ?? {}
  const face = tableAt(manifest, 'interface')
  const name = textOf(manifest, 'name') || plugin.name
  const group = textOf(face, 'displayName') || name
  const parts = installed && plugin.enabled ? await pluginParts(setup, installed, name, group) : []
  const folders = installed ? await folderNames(installed.root) : []
  const readme = installed ? ((await readText(join(installed.root, 'README.md'))) ?? '') : ''
  const contains = parts.length ? parts.map((part) => `${part.kind} ${part.name}`) : folders

  return [
    foundItem({
      provider: 'codex',
      level: 'plugin',
      kind: 'plugin',
      name: plugin.id,
      group,
      file: installed?.manifestFile ?? null,
      trigger: { type: 'settings' },
      rawDescription: textOf(manifest, 'description') || textOf(face, 'shortDescription'),
      inactive: plugin.enabled ? null : { reason: 'disabled' },
      notes: installed ? [] : [{ type: 'missing-file', path: cacheOf(setup, plugin) }],
      content: [
        `Codex plugin ${plugin.id}`,
        JSON.stringify(manifest, null, 2),
        contains.length ? `Contains: ${contains.join(', ')}` : '',
        readme.slice(0, 4000),
      ]
        .filter(Boolean)
        .join('\n\n'),
    }),
    ...parts,
  ]
}

/**
 * Плагины из настроек человека: сам плагин виден всегда (выключенный - только им), включённый
 * добавляет свои скиллы, хуки и MCP уровнем плагинов.
 */
export const codexPluginItems = async (setup: CodexSetup): Promise<FoundItem[]> =>
  (await Promise.all(pluginsOf(setup).map((plugin) => pluginItem(setup, plugin)))).flat()
