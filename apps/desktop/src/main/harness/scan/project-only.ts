import { join, relative, isAbsolute } from 'node:path'

import type { HarnessInactive } from '@shared/harness'
import { holdsProjectHarness } from '@shared/project-harness'
import { isRecord } from '@shared/records'

import type { FoundItem, ScanContext } from './found-item'
import { readJson } from './harness-files'

const OFF: HarnessInactive = { reason: 'project-only' }

const isInside = (folder: string, path: string): boolean => {
  const way = relative(folder, path)

  return way === '' || (!way.startsWith('..') && !isAbsolute(way))
}

/** Плагины Claude Code, которые включил сам проект: его настройки отрезание переживают. */
const projectPlugins = async (project: string): Promise<Set<string>> => {
  const layers = await Promise.all(
    ['settings.json', 'settings.local.json'].map((name) =>
      readJson(join(project, '.claude', name)),
    ),
  )
  // Локальный файл главнее общего: его запись об одном плагине перекрывает прежнюю.
  const enabled = new Map(
    layers.flatMap((layer) =>
      isRecord(layer['enabledPlugins']) ? Object.entries(layer['enabledPlugins']) : [],
    ),
  )

  return new Set(
    [...enabled].filter(([, isOn]) => isOn === true).map(([id]) => id.split('@')[0] ?? id),
  )
}

/** Чужое ли это в проекте без личного слоя: уровень человека, его память, папки выше проекта. */
const isForeign = (item: FoundItem, project: string, plugins: ReadonlySet<string>): boolean => {
  switch (item.level) {
    case 'user':
      return true
    case 'plugin':
      return item.provider !== 'claude' || !plugins.has(item.group ?? '')
    case 'project':
      return item.kind === 'memory' || (item.file !== null && !isInside(project, item.file))
    default:
      return false
  }
}

/**
 * Найденное глазами запуска в проекте «только проектный харнес» (ADR 0319): то, что процессу не
 * достанется, - выключено, провайдер без такого режима - выключен целиком. До старшинства
 * одноимённых: личный скилл, который больше не работает, проектного уже не перекрывает.
 */
export const projectOnlyItems = async (
  items: readonly FoundItem[],
  context: ScanContext,
): Promise<FoundItem[]> => {
  const { projectPath, only } = context

  if (!only || projectPath === null) return [...items]

  const plugins = await projectPlugins(projectPath)

  return items.map((item) => {
    if (!holdsProjectHarness(item.provider)) {
      return { ...item, inactive: { reason: 'provider-off' } }
    }

    return isForeign(item, projectPath, plugins) ? { ...item, inactive: OFF } : item
  })
}
