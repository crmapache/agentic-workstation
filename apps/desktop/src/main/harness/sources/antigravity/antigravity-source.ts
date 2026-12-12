import { join } from 'node:path'

import type { FoundItem, WatchSpec, ScanContext, HarnessSource } from '../../scan/found-item'
import { ideItems } from '../../scan/ide-items'
import { switchesOf, geminiItems, builtinItems } from './antigravity-gemini'
import { CUSTOM_ROOTS, antigravityLaunch, INSTRUCTION_NAMES } from './antigravity-places'
import { projectItems } from './antigravity-project'

const scan = async (context: ScanContext): Promise<FoundItem[]> => {
  const { geminiDir, briefing } = antigravityLaunch(context)
  const { home, projectPath: project } = context
  const parts = await Promise.all([
    builtinItems(geminiDir, home),
    geminiItems({ dir: geminiDir, level: 'ide', label: '--gemini-dir', inactive: null, home }),
    // `--gemini-dir` заменяет `~/.gemini` целиком: всё человека в IDE не читается.
    geminiItems({
      dir: join(home, '.gemini'),
      level: 'user',
      label: '~/.gemini',
      inactive: { reason: 'ide-home' },
      home,
    }),
    project ? projectItems(context, project, await switchesOf(geminiDir)) : Promise.resolve([]),
  ])

  return [
    ...parts.flat(),
    ...ideItems(
      'antigravity',
      { text: briefing, how: 'appended to the system prompt' },
      context.connectors,
    ),
  ]
}

/** Глубина файла: из двух одноимённых проекта ближе к папке разговора тот, что глубже. */
const depthOf = (file: string | null): number => (file ?? '').split('/').length

/**
 * Старшинство одноимённых скиллов и агентов (agy-customizations): проект (ближняя папка
 * главнее дальней), потом глобальная папка, потом встроенное. Скиллы плагинов с приставкой не
 * перекрываются - у них нет ключа.
 */
const rank = (item: FoundItem): number | null => {
  if (item.kind !== 'skill' && item.kind !== 'agent') return null
  if (item.level === 'project' || item.level === 'folder') return 1000 - depthOf(item.file)
  if (item.level === 'ide' || item.level === 'user') return 2000
  if (item.level === 'builtin') return 3000

  return null
}

/** Папки в `config` папки gemini, где лежат настройки (рядом `agy` пишет свои `projects`). */
const CONFIG_FOLDERS = ['rules', 'skills', 'agents', 'global_workflows', 'workflows', 'plugins']

const CONFIG_FILES = [...INSTRUCTION_NAMES, 'hooks.json', 'mcp_config.json', 'config.json']

/**
 * Слежение: папка gemini IDE и человека, проект и его папки настроек. Папки над проектом до
 * корня git меняются редко - их заметит следующее открытие вида.
 */
const watch = (context: ScanContext): WatchSpec[] => {
  const { geminiDir } = antigravityLaunch(context)
  const project = context.projectPath
  const own = (dir: string): WatchSpec[] => [
    { dir, recursive: false, names: [...INSTRUCTION_NAMES, 'config', 'skills', 'antigravity-cli'] },
    { dir: join(dir, 'config'), recursive: false, names: [...CONFIG_FOLDERS, ...CONFIG_FILES] },
    ...CONFIG_FOLDERS.map((name) => ({ dir: join(dir, 'config', name), recursive: true })),
    { dir: join(dir, 'skills'), recursive: true },
    { dir: join(dir, 'antigravity-cli'), recursive: false, names: ['skills', 'builtin'] },
    { dir: join(dir, 'antigravity-cli', 'skills'), recursive: true },
  ]

  return [
    ...own(geminiDir),
    { dir: join(geminiDir, 'antigravity-cli', 'builtin'), recursive: true },
    ...own(join(context.home, '.gemini')),
    ...(project
      ? [
          { dir: project, recursive: false, names: [...INSTRUCTION_NAMES, ...CUSTOM_ROOTS] },
          ...CUSTOM_ROOTS.map((root) => ({ dir: join(project, root), recursive: true })),
        ]
      : []),
  ]
}

/**
 * Харнесс Google Antigravity CLI (`agy` 1.5, ADR 0185) так, как его поднимает IDE: своя папка
 * gemini вместо `~/.gemini` человека, проект - от папки разговора до корня git.
 */
export const ANTIGRAVITY_SOURCE: HarnessSource = { provider: 'antigravity', scan, watch, rank }
