import { join, basename } from 'node:path'

import type { HarnessNote, HarnessLevel, HarnessInactive } from '@shared/harness'
import type { ProviderId } from '@shared/providers'
import { isRecord } from '@shared/records'

import type { FoundHook, FoundItem } from './found-item'
import { foundItem } from './found-item'
import { hashOf, isFile, readText } from './harness-files'

/** Блок хуков в формате Claude Code (его же берут Codex и плагины): событие → группы → хуки. */
export type HookBlock = {
  provider: ProviderId
  level: HarnessLevel
  /** Подпись файла, где хуки записаны: settings.json, ~/.codex/hooks.json, плагин. */
  label: string
  file: string
  hooks: unknown
  /** Переменные в командах: $HOME, $CLAUDE_PROJECT_DIR, ${CLAUDE_PLUGIN_ROOT}. */
  vars: Readonly<Record<string, string>>
  /** Почему хук не работает в IDE; функция - у каждого хука своё (выключен поимённо). */
  inactiveOf?: ((place: HookPlace) => HarnessInactive | null) | undefined
  /**
   * Папка, где команда запускается: `./скрипт.sh` ищется от неё. Antigravity запускает хуки в
   * папке своего hooks.json и в документации пишет скрипты так.
   */
  cwd?: string | undefined
}

/** Место хука в блоке: событие, номер группы и номер хука в ней (так их ключует Codex). */
export type HookPlace = { event: string; group: number; index: number }

const SCRIPT = /\.(?:sh|bash|zsh|py|js|mjs|cjs|ts|rb|pl)$/

/** Папки программ системы и Homebrew: оттуда - интерпретатор, а не скрипт хука. */
const SYSTEM_BIN = /^\/(?:usr|bin|sbin|opt\/homebrew|System|Library\/Frameworks)\//

/** Подставить переменные и «~»; кавычки вокруг слова снять. */
const expand = (word: string, vars: Readonly<Record<string, string>>): string => {
  const bare = word.replace(/^["']|["']$/g, '')
  const withVars = bare.replace(/\$\{(\w+)\}|\$(\w+)/g, (all, braced, plain) => {
    const name = (braced ?? plain) as string

    return vars[name] ?? all
  })
  const home = vars['HOME']

  return home && withVars.startsWith('~/') ? `${home}${withVars.slice(1)}` : withVars
}

/** Слова команды, похожие на путь к файлу: скрипт хука и то, что он читает. */
const pathWords = (
  command: string,
  vars: Readonly<Record<string, string>>,
  cwd: string | undefined,
): string[] =>
  (command.match(/"[^"]*"|'[^']*'|\S+/g) ?? [])
    .map((word) => expand(word, vars))
    .map((word) => (cwd && /^\.{1,2}\//.test(word) ? join(cwd, word) : word))
    .filter((word) => word.startsWith('/') && !word.includes('$'))

type Handler = { type: string; command: string; text: string; timeoutMs: number; only: string }

/** Срок хука, если настройки его не назвали. */
const HOOK_TIMEOUT_MS = 60_000

const handlerOf = (value: unknown): Handler | null => {
  if (!isRecord(value)) return null

  const type = typeof value['type'] === 'string' ? value['type'] : 'command'
  const command = ['command', 'prompt', 'url']
    .map((key) => value[key])
    .find((field): field is string => typeof field === 'string')
  const tool = [value['server'], value['tool']].filter((part) => typeof part === 'string')

  const { timeout } = value

  return {
    type,
    command: command ?? tool.join(' · '),
    text: JSON.stringify(value, null, 2),
    timeoutMs: typeof timeout === 'number' && timeout > 0 ? timeout * 1000 : HOOK_TIMEOUT_MS,
    only: typeof value['if'] === 'string' ? value['if'] : '',
  }
}

/** Имя хука: файл скрипта, иначе начало команды. */
const nameOf = (handler: Handler, script: string | null): string =>
  script ? basename(script) : handler.command.replace(/\s+/g, ' ').slice(0, 60) || handler.type

const runOf = (
  { vars }: HookBlock,
  { event }: HookPlace,
  matcher: string,
  { command, timeoutMs, only }: Handler,
): FoundHook => {
  const plugin = vars['CLAUDE_PLUGIN_ROOT']

  return {
    event,
    matcher,
    command,
    timeoutMs,
    only,
    vars: plugin ? { CLAUDE_PLUGIN_ROOT: plugin } : {},
  }
}

const hookItem = async (
  block: HookBlock,
  place: HookPlace,
  matcher: string,
  handler: Handler,
): Promise<FoundItem> => {
  const words = handler.type === 'command' ? pathWords(handler.command, block.vars, block.cwd) : []
  const notes: HarnessNote[] = []
  const existing: string[] = []

  for (const word of words) {
    if (await isFile(word)) existing.push(word)
    else if (SCRIPT.test(word)) notes.push({ type: 'missing-file', path: word })
  }

  // Скрипт - файл с окончанием скрипта; интерпретатор (/usr/bin/python3) скриптом не считается.
  const script =
    existing.find((word) => SCRIPT.test(word)) ??
    existing.find((word) => !SYSTEM_BIN.test(word)) ??
    null
  const read = script ? ((await readText(script)) ?? '') : ''
  const scriptText = read.includes('\0') ? '' : read

  const head = [`Hook event: ${place.event}`, `Matcher: ${matcher || '(any)'}`, handler.text]
  const content = scriptText
    ? `${head.join('\n')}\n\nScript ${script ?? ''}:\n${scriptText}`
    : head.join('\n')

  return foundItem({
    provider: block.provider,
    level: block.level,
    kind: 'hook',
    name: nameOf(handler, script),
    group: block.label,
    file: script ?? block.file,
    trigger: { type: 'event', event: place.event, matcher },
    rawDescription: handler.command.replace(/\s+/g, ' ').slice(0, 240),
    inactive: block.inactiveOf?.(place) ?? null,
    notes,
    content,
    // Скрипт - часть смысла хука: правка скрипта без правки настроек - тоже «изменился».
    hash: hashOf('hook', head.join('\n'), scriptText),
    ...(handler.type === 'command' && {
      hook: runOf(block, place, matcher, handler),
      hookScript: scriptText,
    }),
  })
}

/** Хуки блока: каждый обработчик - свой элемент, все работают разом (не перекрываются). */
export const hookItems = async (block: HookBlock): Promise<FoundItem[]> => {
  if (!isRecord(block.hooks)) return []

  const items: Promise<FoundItem>[] = []

  for (const [event, groups] of Object.entries(block.hooks)) {
    if (!Array.isArray(groups)) continue

    groups.forEach((group: unknown, groupIndex) => {
      if (!isRecord(group) || !Array.isArray(group['hooks'])) return

      const matcher = typeof group['matcher'] === 'string' ? group['matcher'] : ''

      group['hooks'].forEach((value: unknown, index) => {
        const handler = handlerOf(value)

        if (handler)
          items.push(hookItem(block, { event, group: groupIndex, index }, matcher, handler))
      })
    })
  }

  return Promise.all(items)
}
