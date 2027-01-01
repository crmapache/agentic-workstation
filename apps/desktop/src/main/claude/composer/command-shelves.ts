import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { CommandShelf } from './command-scan'

/**
 * Полки команд для подсказки «/» по старшинству CLI: проект, свои, плагины. Плагины -
 * установленные (`plugins/installed_plugins.json`) и включённые для этого проекта:
 * включение - слоями настроек, проект поверх своих.
 */

const readJson = async (file: string): Promise<Record<string, unknown>> => {
  try {
    const value: unknown = JSON.parse(await readFile(file, 'utf8'))

    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

/** Включён ли плагин: слои настроек, младшие перекрывают старших. */
const enabledPlugins = async (projectPath: string, home: string) => {
  const layers = await Promise.all(
    [
      join(home, 'settings.json'),
      join(projectPath, '.claude', 'settings.json'),
      join(projectPath, '.claude', 'settings.local.json'),
    ].map(readJson),
  )

  return Object.assign({}, ...layers.map((layer) => record(layer['enabledPlugins']))) as Record<
    string,
    unknown
  >
}

/** Установленный плагин, видимый в проекте: id (имя@маркетплейс), папка и включён ли он. */
export type VisiblePlugin = { id: string; name: string; installPath: string; enabled: boolean }

/**
 * Установленные плагины, видимые в этом проекте: установка для человека - везде, установка
 * для проекта - только в нём. Проекта нет (null) - только установки для человека, включение -
 * по его настройкам. Его же читает вид харнесса (ADR 0185).
 */
export const visiblePlugins = async (
  projectPath: string | null,
  home: string,
): Promise<VisiblePlugin[]> => {
  const installed = record(
    (await readJson(join(home, 'plugins', 'installed_plugins.json')))['plugins'],
  )
  const enabled = projectPath
    ? await enabledPlugins(projectPath, home)
    : record((await readJson(join(home, 'settings.json')))['enabledPlugins'])

  return Object.entries(installed).flatMap(([id, entries]) => {
    if (!Array.isArray(entries)) return []

    const entry = entries.map(record).find((item) => {
      const scope = item['scope']

      return scope === 'user' || (projectPath !== null && item['projectPath'] === projectPath)
    })
    const installPath = entry?.['installPath']

    if (typeof installPath !== 'string') return []

    return [{ id, name: id.split('@')[0] ?? id, installPath, enabled: enabled[id] !== false }]
  })
}

/** Папки включённых плагинов, видимых в этом проекте: выключенный плагин - мимо. */
export const pluginShelves = async (projectPath: string, home: string): Promise<CommandShelf[]> =>
  (await visiblePlugins(projectPath, home))
    .filter((plugin) => plugin.enabled)
    .map(({ name, installPath }) => ({
      commands: join(installPath, 'commands'),
      skills: join(installPath, 'skills'),
      prefix: `${name}:`,
    }))

const projectShelf = (projectPath: string): CommandShelf => ({
  commands: join(projectPath, '.claude', 'commands'),
  skills: join(projectPath, '.claude', 'skills'),
  prefix: '',
})

/** Полки проекта «только проектный харнес» (ADR 0319): свои команды и скиллы IDE. */
export const isolatedShelves = (projectPath: string, ideSkills: string): CommandShelf[] => [
  projectShelf(projectPath),
  { commands: join(ideSkills, '..', 'commands'), skills: ideSkills, prefix: '' },
]

/** Все полки проекта по старшинству. */
export const commandShelves = async (
  projectPath: string,
  home: string,
): Promise<CommandShelf[]> => [
  projectShelf(projectPath),
  { commands: join(home, 'commands'), skills: join(home, 'skills'), prefix: '' },
  ...(await pluginShelves(projectPath, home)),
]
