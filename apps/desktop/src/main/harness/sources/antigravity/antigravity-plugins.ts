import { join } from 'node:path'

import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { isFile, readJson, readText, folderNames } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import { mcpItems } from '../../scan/mcp-items'
import { agyHookItems } from './antigravity-hooks'
import { agySkills, ruleItems } from './antigravity-markdown'
import type { AgyPlace } from './antigravity-places'
import { withRuleLimit, INSTRUCTION_NAMES } from './antigravity-places'

/** Включённость плагинов из config.json папки gemini: `plugins.<папка>.enabled`. */
export type PluginSwitches = Record<string, unknown>

/**
 * Включён ли плагин: запись в config.json главнее, без неё - `"disabled": true` в plugin.json
 * (так поставляются выключенными некоторые встроенные), иначе включён.
 */
const isEnabled = (folder: string, manifest: Record<string, unknown>, switches: PluginSwitches) => {
  const entry = switches[folder]
  const recorded = isRecord(entry) ? entry['enabled'] : undefined

  return typeof recorded === 'boolean' ? recorded : manifest['disabled'] !== true
}

/**
 * Части включённого плагина: скиллы (с приставкой плагина - не перекрываются), `rules/` (общий
 * AGENTS.md или GEMINI.md - инструкции, остальное - правила), hooks.json в корне плагина и его
 * серверы MCP.
 */
const pluginParts = async (place: AgyPlace, root: string, name: string, home: string) => {
  const part: AgyPlace = { ...place, dir: root, label: name, inactive: null, folder: null }
  const mcpFile = join(root, 'mcp_config.json')
  const [skills, rules, instructions, hooks, mcp] = await Promise.all([
    agySkills(place.level, join(root, 'skills'), name, null),
    ruleItems(part, null),
    Promise.all(
      INSTRUCTION_NAMES.map(async (file) =>
        withRuleLimit(
          await instructionItems({
            provider: 'antigravity',
            level: place.level,
            file: join(root, 'rules', file),
            label: `${name}/rules/${file}`,
            trigger: { type: 'always' },
          }),
          join(root, 'rules', file),
        ),
      ),
    ),
    agyHookItems({
      level: place.level,
      file: join(root, 'hooks.json'),
      label: `${name}/hooks.json`,
      inactive: null,
      home,
    }),
    readJson(mcpFile).then((json) =>
      mcpItems({
        provider: 'antigravity',
        level: place.level,
        label: name,
        file: mcpFile,
        servers: json['mcpServers'],
        inactive: null,
      }),
    ),
  ])

  return [
    ...skills.map((item) => ({ ...item, name: `${name}:${item.name}`, slot: null })),
    ...rules.filter((item) => !INSTRUCTION_NAMES.includes(`${item.name}.md`)),
    ...instructions.flat(),
    ...hooks,
    ...mcp,
  ]
}

/**
 * Плагины `plugins/<имя>/plugin.json`: сам плагин и, если он включён и работает в IDE, всё, что
 * он приносит. Выключенный виден одним элементом.
 */
export const pluginItems = async (
  place: AgyPlace,
  switches: PluginSwitches,
  home: string,
): Promise<FoundItem[]> => {
  const dir = join(place.dir, 'plugins')
  const lists = await Promise.all(
    (await folderNames(dir)).map(async (folder) => {
      const root = join(dir, folder)
      const file = join(root, 'plugin.json')

      if (!(await isFile(file))) return []

      const manifest = await readJson(file)
      const name =
        typeof manifest['name'] === 'string' && manifest['name'] ? manifest['name'] : folder
      const enabled = isEnabled(folder, manifest, switches)
      const parts = enabled && !place.inactive ? await pluginParts(place, root, name, home) : []
      const readme = (await readText(join(root, 'README.md'))) ?? ''
      const description = typeof manifest['description'] === 'string' ? manifest['description'] : ''

      return [
        foundItem({
          provider: 'antigravity',
          level: place.level,
          kind: 'plugin',
          name,
          group: `${place.label}/plugins`,
          file,
          trigger: { type: 'settings' },
          rawDescription: description,
          inactive: place.inactive ?? (enabled ? null : { reason: 'disabled' }),
          content: [
            `Antigravity plugin ${name}`,
            JSON.stringify(manifest, null, 2),
            parts.length
              ? `Contains: ${parts.map((part) => `${part.kind} ${part.name}`).join(', ')}`
              : `Folders: ${(await folderNames(root)).join(', ')}`,
            readme.slice(0, 4000),
          ]
            .filter(Boolean)
            .join('\n\n'),
        }),
        ...parts,
      ]
    }),
  )

  return lists.flat()
}
