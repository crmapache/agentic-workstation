import { join, isAbsolute } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { matchesGlob } from '../../scan/globs'
import { readText } from '../../scan/harness-files'
import { mcpItems } from '../../scan/mcp-items'
import { parseJsonc } from '../../../fs/jsonc'

/** Конфиг OpenCode (JSON или JSONC); битый, не объект или нет файла - пусто. */
export const configObjectOf = (text: string): Record<string, unknown> => {
  const value = parseJsonc(text)

  return isRecord(value) ? value : {}
}

/** Файл конфига одного уровня: где лежит, как подписан и работает ли в IDE. */
export type ConfigFile = {
  level: HarnessLevel
  file: string
  label: string
  inactive: HarnessInactive | null
  json: Record<string, unknown>
}

/** Найденные конфиги папки по именам (JSONC читается тем же разбором); нет файла - мимо. */
export const readConfigs = async (
  files: readonly { file: string; label: string }[],
  level: HarnessLevel,
  inactive: HarnessInactive | null,
): Promise<ConfigFile[]> => {
  const read = await Promise.all(
    files.map(async (one) => ({ ...one, text: await readText(one.file) })),
  )

  return read.flatMap(({ file, label, text }) =>
    text === null ? [] : [{ level, file, label, inactive, json: configObjectOf(text) }],
  )
}

/** Серверы MCP: конфиг второй версии - `mcp.servers`, первой - сами ключи `mcp`. */
const serversOf = (json: Record<string, unknown>): unknown => {
  const mcp = json['mcp']

  return isRecord(mcp) && isRecord(mcp['servers']) ? mcp['servers'] : mcp
}

/** Плагины npm: строка-пакет или пара [пакет, настройки]; v1 звал поле `plugin`. */
const pluginSpecs = (json: Record<string, unknown>): string[] => {
  const list = json['plugins'] ?? json['plugin']

  return Array.isArray(list)
    ? list.flatMap((entry: unknown) => {
        const spec: unknown = Array.isArray(entry) ? entry[0] : entry

        return typeof spec === 'string' ? [spec] : []
      })
    : []
}

const permissionItems = (config: ConfigFile): FoundItem[] => {
  const permissions = config.json['permissions'] ?? config.json['permission']

  if (permissions === undefined) return []

  const text = JSON.stringify(permissions, null, 2)

  return [
    foundItem({
      provider: 'opencode',
      level: config.level,
      kind: 'permissions',
      name: config.label,
      group: config.label,
      file: config.file,
      trigger: { type: 'settings' },
      rawDescription: text.replace(/\s+/g, ' ').slice(0, 240),
      inactive: config.inactive,
      content: `OpenCode permissions in ${config.label}:\n${text}`,
    }),
  ]
}

/**
 * Серверы MCP, разрешения и плагины npm одного конфига. Серверы шлюза IDE приходят процессу
 * своим конфигом под своими именами - одноимённых с проектом у них нет, и серверы проекта
 * работают рядом.
 */
export const configItems = (config: ConfigFile): FoundItem[] => [
  ...mcpItems({
    provider: 'opencode',
    level: config.level,
    label: config.label,
    file: config.file,
    servers: serversOf(config.json),
    inactive: config.inactive,
  }),
  ...permissionItems(config),
  ...pluginSpecs(config.json).map((spec) =>
    foundItem({
      provider: 'opencode',
      level: config.level,
      kind: 'plugin',
      name: spec,
      group: config.label,
      file: config.file,
      trigger: { type: 'settings' },
      rawDescription: `npm package ${spec}`,
      inactive: config.inactive,
      content: `OpenCode plugin from npm: ${spec} (listed in ${config.label}). Its hooks run on OpenCode events.`,
    }),
  ),
]

const GLOB = /[*?{[]/

/**
 * Файлы из поля `instructions`: адреса OpenCode качает сам - скан их не трогает; `~/` - от
 * домашней папки, относительный путь и маска - от base (у проекта - его корень, маска
 * проверяется по файлам проекта).
 */
export const instructionFiles = (
  config: ConfigFile,
  base: string,
  home: string,
  projectFiles: readonly string[] | null,
): string[] => {
  const list = config.json['instructions']
  const entries = Array.isArray(list)
    ? list.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
    : []

  return entries.flatMap((entry) => {
    if (/^https?:\/\//.test(entry)) return []
    if (entry.startsWith('~/')) return [join(home, entry.slice(2))]
    if (isAbsolute(entry)) return GLOB.test(entry) ? [] : [entry]
    if (!GLOB.test(entry)) return [join(base, entry)]

    return (projectFiles ?? [])
      .filter((path) => matchesGlob(path, entry))
      .map((path) => join(base, path))
  })
}
