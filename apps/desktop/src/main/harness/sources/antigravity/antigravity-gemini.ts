import { join } from 'node:path'

import type { HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { readJson } from '../../scan/harness-files'
import { placeItems, agyInstructions } from './antigravity-folder'
import { agySkills } from './antigravity-markdown'
import type { AgyPlace } from './antigravity-places'
import type { PluginSwitches } from './antigravity-plugins'
import { pluginItems } from './antigravity-plugins'

/** Папка gemini одного уровня: своя IDE (`--gemini-dir`) или `~/.gemini` человека. */
export type GeminiDir = {
  dir: string
  level: 'ide' | 'user'
  /** Подпись: `--gemini-dir` или `~/.gemini`. */
  label: string
  inactive: HarnessInactive | null
  home: string
}

/** Включённость плагинов из config.json папки gemini (`plugins.<папка>.enabled`). */
export const switchesOf = async (gemini: string): Promise<PluginSwitches> => {
  const plugins = (await readJson(join(gemini, 'config', 'config.json')))['plugins']

  return isRecord(plugins) ? plugins : {}
}

/**
 * Глобальные настройки `agy` из папки gemini: GEMINI.md и AGENTS.md (в самой папке и в
 * `config`), всё из `config` (правила, скиллы, агенты, хуки, MCP, плагины, воркфлоу в
 * `global_workflows` и `workflows`) и скиллы в `antigravity-cli/skills` и `skills`.
 */
export const geminiItems = async (gemini: GeminiDir): Promise<FoundItem[]> => {
  const place: AgyPlace = {
    level: gemini.level,
    dir: join(gemini.dir, 'config'),
    label: `${gemini.label}/config`,
    inactive: gemini.inactive,
    folder: null,
  }
  const parts = await Promise.all([
    agyInstructions(place, gemini.dir, (name) => `${gemini.label}/${name}`),
    placeItems(place, {
      workflows: ['global_workflows', 'workflows'],
      projectFiles: null,
      switches: await switchesOf(gemini.dir),
      home: gemini.home,
    }),
    ...['antigravity-cli/skills', 'skills'].map((path) =>
      agySkills(gemini.level, join(gemini.dir, path), `${gemini.label}/${path}`, gemini.inactive),
    ),
  ])

  return parts.flat()
}

/**
 * Встроенное в `agy`: скиллы и плагины, которые он сам раскладывает в
 * `antigravity-cli/builtin` своей папки gemini. Включённость встроенного плагина - из config.json
 * той же папки.
 */
export const builtinItems = async (geminiDir: string, home: string): Promise<FoundItem[]> => {
  const dir = join(geminiDir, 'antigravity-cli', 'builtin')
  const label = '--gemini-dir/antigravity-cli/builtin'
  const place: AgyPlace = { level: 'builtin', dir, label, inactive: null, folder: null }
  const parts = await Promise.all([
    agySkills('builtin', join(dir, 'skills'), `${label}/skills`, null),
    pluginItems(place, await switchesOf(geminiDir), home),
  ])

  return parts.flat()
}
