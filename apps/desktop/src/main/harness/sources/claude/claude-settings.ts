import { join } from 'node:path'

import type { HarnessLevel } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { readJson } from '../../scan/harness-files'
import { hookItems } from '../../scan/hook-items'
import { MANAGED_DIR, repositoryFiles } from '../../../claude/settings/setting-layers'

/** Файл настроек Claude Code: уровень харнесса и подпись. */
type SettingsFile = { level: HarnessLevel; file: string; label: string }

/** Файлы настроек от общего к частному: политика организации, человек, проект, локальный проекта. */
export const settingsFiles = (claudeHome: string, projectPath: string | null): SettingsFile[] => [
  { level: 'policy', file: join(MANAGED_DIR, 'managed-settings.json'), label: 'Managed settings' },
  { level: 'user', file: join(claudeHome, 'settings.json'), label: '~/.claude/settings.json' },
  ...(projectPath
    ? repositoryFiles(projectPath)
        .reverse()
        .map(({ file, layer }) => ({
          level: 'project' as const,
          file,
          label: layer === 'local' ? '.claude/settings.local.json' : '.claude/settings.json',
        }))
    : []),
]

const PERMISSION_KEYS = ['allow', 'ask', 'deny', 'defaultMode', 'additionalDirectories'] as const

/** Разрешения файла настроек одной карточкой: что можно без вопроса, что спросить, что нельзя. */
const permissionItem = (source: SettingsFile, permissions: unknown): FoundItem[] => {
  if (!isRecord(permissions)) return []

  const kept = Object.fromEntries(
    PERMISSION_KEYS.filter((key) => permissions[key] !== undefined).map((key) => [
      key,
      permissions[key],
    ]),
  )
  const rules = ['allow', 'ask', 'deny'].flatMap((key) =>
    Array.isArray(permissions[key]) ? (permissions[key] as unknown[]) : [],
  )

  if (Object.keys(kept).length === 0) return []

  return [
    foundItem({
      provider: 'claude',
      level: source.level,
      kind: 'permissions',
      name: source.label,
      group: source.label,
      file: source.file,
      trigger: { type: 'settings' },
      rawDescription: rules.slice(0, 6).map(String).join(', '),
      content: `Claude Code permissions in ${source.label}:\n${JSON.stringify(kept, null, 2)}`,
    }),
  ]
}

/**
 * Хуки и разрешения из настроек всех слоёв. `disableAllHooks` в любом слое гасит все хуки,
 * `allowManagedHooksOnly` в политике - все, кроме хуков политики (документация Claude Code).
 */
export const settingsItems = async (
  claudeHome: string,
  projectPath: string | null,
  home: string,
): Promise<FoundItem[]> => {
  const files = settingsFiles(claudeHome, projectPath)
  const all = await Promise.all(
    files.map(async (source) => ({ source, json: await readJson(source.file) })),
  )
  const allOff = all.some(({ json }) => json['disableAllHooks'] === true)
  const managedOnly = all.some(
    ({ source, json }) => source.level === 'policy' && json['allowManagedHooksOnly'] === true,
  )
  const vars = { HOME: home, CLAUDE_PROJECT_DIR: projectPath ?? '', CLAUDE_CONFIG_DIR: claudeHome }
  const items = await Promise.all(
    all.map(async ({ source, json }) => [
      ...(await hookItems({
        provider: 'claude',
        level: source.level,
        label: source.label,
        file: source.file,
        hooks: json['hooks'],
        vars,
        inactiveOf: () =>
          allOff || (managedOnly && source.level !== 'policy') ? { reason: 'disabled' } : null,
      })),
      ...permissionItem(source, json['permissions']),
    ]),
  )

  return items.flat()
}
