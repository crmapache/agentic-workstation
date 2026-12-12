import { join, dirname } from 'node:path'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'

import type { FoundItem, ScanContext } from '../../scan/found-item'
import { readText } from '../../scan/harness-files'
import { antigravityAgent } from '../../../antigravity/antigravity-agent'

/**
 * Как IDE поднимает `agy`: папка панели в userData (provider-panels.ts), а из неё запуск -
 * `agy acp --gemini-dir <папка>`. Папку берём из самого запуска, а не повторяем её имя: поменяет
 * IDE флаг - скан увидит то же, что `agy`.
 */
export const antigravityLaunch = (
  context: ScanContext,
): { geminiDir: string; briefing: string } => {
  const root = join(context.dataDir, 'antigravity')
  const agent = antigravityAgent(root)
  const args = agent.launch('default').args
  const at = args.indexOf('--gemini-dir')

  return {
    geminiDir: (at >= 0 ? args[at + 1] : undefined) ?? join(root, 'gemini'),
    briefing: agent.briefing,
  }
}

/**
 * Корни настроек в папке: `.agents`, старые `.agent` и варианты с подчёркиванием - `agy`
 * ищет все четыре (его встроенный скилл agy-customizations).
 */
export const CUSTOM_ROOTS = ['.agents', '.agent', '_agents', '_agent'] as const

/** Файлы инструкций без шапки: в контексте всегда (у вложенной папки - при работе в ней). */
export const INSTRUCTION_NAMES = ['AGENTS.md', 'GEMINI.md']

/** Где лежит папка настроек и как она видна в IDE. */
export type AgyPlace = {
  level: HarnessLevel
  /** Папка настроек: корень `.agents` проекта или `config` папки gemini. */
  dir: string
  /** Подпись папки: `.agents`, `--gemini-dir/config`, `~/.gemini/config`. */
  label: string
  inactive: HarnessInactive | null
  /** Вложенная папка проекта, чьи правила грузятся при работе в ней; null - не вложенная. */
  folder: string | null
}

/** Предел одного файла правил: длиннее `agy` режет по строкам (agy-customizations, rules.md). */
export const RULE_BYTES_MAX = 24_000

/** Файл правил длиннее предела - замечание у первого раздела. */
export const withRuleLimit = async (items: FoundItem[], file: string): Promise<FoundItem[]> => {
  const text = await readText(file)
  const first = items[0]

  if (first && text !== null && Buffer.byteLength(text, 'utf8') > RULE_BYTES_MAX) {
    first.notes.push({ type: 'over-limit', limit: RULE_BYTES_MAX })
  }

  return items
}

/** Папки от проекта вверх до корня git включительно: настройки каждой `agy` собирает. */
export const chainTo = (project: string, root: string): string[] => {
  if (project !== root && !project.startsWith(`${root}/`)) return [project]

  const dirs = [project]

  for (let dir = project; dir !== root && dir !== dirname(dir);) {
    dir = dirname(dir)
    dirs.push(dir)
  }

  return dirs
}
