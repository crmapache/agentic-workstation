import { homedir } from 'node:os'
import { join } from 'node:path'

import type { ProviderId } from '@shared/providers'

import { loginShellEnv } from '../../process/shell-env'
import { listProjectFiles } from '../../search/project-files'
import { claudeHome } from '../../claude/history/transcript-paths'
import type { FoundHook, FoundItem, ScanContext } from '../../harness/scan/found-item'
import { readText } from '../../harness/scan/harness-files'
import { scanHarness } from '../../harness/scan/harness-scan'
import { HARNESS_SOURCES } from '../../harness/sources/harness-sources'

/** Скилл, агент или команда гостя: что это и где лежит на его компьютере. */
export type HarnessEntry = { name: string; description: string; path: string }

/**
 * Харнес гостя для агента на чужом аккаунте (ADR 0309). Процесс у хозяина файлов гостя не видит и сам
 * их не найдёт: инструкции едут текстом, остальное - списком с путями, агент читает их своими руками.
 */
export type GuestHarness = {
  /** Инструкции и правила, которые действуют всегда. */
  instructions: string
  /** Правила и инструкции папок: какие файлы касаются и где лежит текст. */
  scoped: { globs: string[]; path: string }[]
  skills: HarnessEntry[]
  agents: HarnessEntry[]
  commands: HarnessEntry[]
  /** Хуки-команды: их выполняет IDE гостя (guest-hooks.ts). */
  hooks: FoundHook[]
}

export const EMPTY_HARNESS: GuestHarness = {
  instructions: '',
  scoped: [],
  skills: [],
  agents: [],
  commands: [],
  hooks: [],
}

/** Инструкций больше этого обрезаются: в каждом ходе они едут целиком. */
const INSTRUCTIONS_MAX = 200_000

const contextOf = async (dataDir: string, projectPath: string): Promise<ScanContext> => {
  const env = await loginShellEnv()
  const home = env['HOME'] || homedir()

  return {
    home,
    claudeHome: await claudeHome(),
    codexHome: env['CODEX_HOME'] || join(home, '.codex'),
    dataDir,
    projectPath,
    // На чужом аккаунте проект без личного слоя не работает вовсе (ADR 0319).
    only: false,
    connectors: [],
    projectFiles: async () =>
      (await listProjectFiles(projectPath).catch(() => ({ paths: [] }))).paths,
  }
}

const entriesOf = (items: readonly FoundItem[], kind: FoundItem['kind']): HarnessEntry[] => {
  const seen = new Set<string>()

  return items.flatMap(({ kind: one, name, rawDescription, file }) => {
    if (one !== kind || !file || seen.has(name)) return []

    seen.add(name)

    return [{ name, description: rawDescription, path: file }]
  })
}

/** Какие файлы касаются правила: маски или папка; действует всегда - null. */
const scopeOf = ({ trigger }: FoundItem): string[] | null => {
  if (trigger.type === 'paths') return trigger.globs
  if (trigger.type === 'folder') return [`${trigger.folder}/**`]

  return null
}

/**
 * Пакет из найденного на диске. Выключенное и перекрытое не едет, уровень IDE - тоже: своё IDE
 * говорит агенту сама. native - инструкции, которые провайдер у гостя прочтёт без нас.
 */
export const packHarness = async (
  found: readonly FoundItem[],
  native: (item: FoundItem) => boolean = () => false,
): Promise<GuestHarness> => {
  const items = found.filter((item) => !item.inactive && item.level !== 'ide')
  const texts = items.filter(
    (item) => (item.kind === 'instructions' || item.kind === 'rule') && !native(item),
  )
  const always = [
    ...new Set(texts.flatMap((item) => (scopeOf(item) || !item.file ? [] : [item.file]))),
  ]
  const scoped = new Map<string, string[]>()

  for (const item of texts) {
    const globs = scopeOf(item)

    if (globs && item.file) scoped.set(item.file, globs)
  }

  const parts = await Promise.all(
    always.map(async (file) => {
      const text = await readText(file)

      return text?.trim() ? `Contents of ${file}:\n\n${text.trim()}` : ''
    }),
  )

  return {
    instructions: parts.filter(Boolean).join('\n\n').slice(0, INSTRUCTIONS_MAX),
    scoped: [...scoped].map(([path, globs]) => ({ path, globs })),
    skills: entriesOf(items, 'skill'),
    agents: entriesOf(items, 'agent'),
    commands: entriesOf(items, 'command'),
    hooks: items.flatMap((item) => (item.hook ? [item.hook] : [])),
  }
}

/** Харнес гостя у этого провайдера в этом проекте. Сбой скана - пустой пакет: разговор важнее. */
export const guestHarness = async (
  dataDir: string,
  provider: ProviderId,
  projectPath: string,
  native?: (item: FoundItem) => boolean,
): Promise<GuestHarness> => {
  try {
    const sources = HARNESS_SOURCES.filter((source) => source.provider === provider)
    const { items } = await scanHarness(sources, await contextOf(dataDir, projectPath))

    return await packHarness(items, native)
  } catch (error) {
    console.warn('[sharing] харнес гостя не собрался', error)

    return EMPTY_HARNESS
  }
}

const listed = (title: string, entries: readonly HarnessEntry[]): string =>
  entries.length === 0
    ? ''
    : [title, ...entries.map((one) => `- ${one.name}: ${one.description} (${one.path})`)].join('\n')

/** Пакет словами для модели: у провайдера, который инструкции берёт одним текстом. */
export const harnessBriefing = (harness: GuestHarness): string =>
  [
    harness.instructions &&
      `Instructions of the user, follow them exactly:\n\n${harness.instructions}`,
    harness.scoped.length > 0 &&
      [
        'Rules of the user for some files. Before you change a file that matches, read its rule:',
        ...harness.scoped.map(({ globs, path }) => `- ${globs.join(', ')}: ${path}`),
      ].join('\n'),
    listed(
      'Skills of the user. When a task fits one, or the user names it, read its file first and follow it:',
      harness.skills,
    ),
    listed(
      'Agents of the user. When you delegate a task that fits one, give the subagent the text of its file:',
      harness.agents,
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
