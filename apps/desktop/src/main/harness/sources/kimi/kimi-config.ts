import { basename } from 'node:path'

import { parse } from 'smol-toml'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { readJson, readText } from '../../scan/harness-files'
import { metaText, tokensOf } from '../../scan/harness-markdown'
import { hookItems } from '../../scan/hook-items'
import { markdownFiles } from '../../scan/markdown-files'
import { mcpItems } from '../../scan/mcp-items'

/** Файл или папка Kimi одного уровня: где лежит, как подписан и работает ли в IDE. */
export type KimiPlace = {
  level: HarnessLevel
  path: string
  label: string
  inactive: HarnessInactive | null
}

/** TOML как объект; битый или нет файла - пусто, чужой файл скан не роняет. */
const readToml = async (file: string): Promise<Record<string, unknown>> => {
  const text = await readText(file)

  if (text === null) return {}

  try {
    const value: unknown = parse(text)

    return isRecord(value) ? value : {}
  } catch {
    return {}
  }
}

/**
 * Хуки Kimi - `[[hooks]]` в config.toml (event, matcher, command, timeout) - в виде блока Claude
 * Code: событие → группа с matcher → обработчик.
 */
export const kimiHookItems = async (config: KimiPlace, home: string): Promise<FoundItem[]> => {
  const list = (await readToml(config.path))['hooks']
  const byEvent: Record<string, unknown[]> = {}

  for (const hook of Array.isArray(list) ? list : []) {
    if (!isRecord(hook) || typeof hook['event'] !== 'string') continue

    const matcher = typeof hook['matcher'] === 'string' ? hook['matcher'] : ''
    const handler = Object.fromEntries(
      Object.entries(hook).filter(([key]) => key !== 'event' && key !== 'matcher'),
    )

    byEvent[hook['event']] = [
      ...(byEvent[hook['event']] ?? []),
      { matcher, hooks: [{ type: 'command', ...handler }] },
    ]
  }

  return hookItems({
    provider: 'kimi',
    level: config.level,
    label: config.label,
    file: config.path,
    hooks: byEvent,
    vars: { HOME: home },
    inactiveOf: () => config.inactive,
  })
}

/** Серверы MCP файла Kimi (`mcpServers`, как у Claude Code). */
export const kimiMcpItems = async (place: KimiPlace): Promise<FoundItem[]> =>
  mcpItems({
    provider: 'kimi',
    level: place.level,
    label: place.label,
    file: place.path,
    servers: (await readJson(place.path))['mcpServers'],
    inactive: place.inactive,
  })

/** Ключи, где в настройках живут секреты: их значения в текст для модели не идут. */
const SECRET = /key|token|secret|password|auth|env|header|credential/i

const withoutSecrets = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(withoutSecrets)
    : isRecord(value)
      ? Object.fromEntries(
          Object.entries(value).map(([key, inner]) => [
            key,
            SECRET.test(key) ? '(hidden)' : withoutSecrets(inner),
          ]),
        )
      : value

/**
 * Локальные настройки проекта (`.kimi-code/local.toml`: правила разрешений, доп. папки) - одной
 * карточкой разрешений. Kimi читает их только в доверенной папке.
 */
export const localSettingsItems = async (place: KimiPlace): Promise<FoundItem[]> => {
  if ((await readText(place.path)) === null) return []

  const settings = JSON.stringify(withoutSecrets(await readToml(place.path)), null, 2)

  return [
    foundItem({
      provider: 'kimi',
      level: place.level,
      kind: 'permissions',
      name: place.label,
      group: place.label,
      file: place.path,
      trigger: { type: 'settings' },
      rawDescription: settings.replace(/\s+/g, ' ').slice(0, 240),
      inactive: place.inactive,
      content: `Kimi Code local project settings in ${place.label}:\n${settings}`,
    }),
  ]
}

/**
 * Субагенты Kimi: `.md` с шапкой в папке агентов (и подпапках); без шапки Kimi файл не берёт.
 * Имя - поле name или имя файла, модель выбирает по описанию и «когда брать». skip - файлы, которые
 * агентами не считаются (профиль IDE в её папке).
 */
export const kimiAgentItems = async (
  place: KimiPlace,
  skip: readonly string[] = [],
): Promise<FoundItem[]> =>
  (await markdownFiles(place.path, 3))
    .filter((agent) => Object.keys(agent.meta).length > 0 && !skip.includes(agent.stem))
    .map((agent) => {
      const name = metaText(agent.meta, 'name') || basename(agent.stem)
      const description = [metaText(agent.meta, 'description'), metaText(agent.meta, 'whenToUse')]
        .filter(Boolean)
        .join(' ')

      return foundItem({
        provider: 'kimi',
        level: place.level,
        kind: 'agent',
        name,
        group: place.label,
        file: agent.file,
        realFile: agent.realFile,
        trigger: { type: 'invoke', command: null, model: true },
        rawDescription: description,
        startTokens: tokensOf(`${name} ${description}`),
        inactive: place.inactive,
        notes: metaText(agent.meta, 'description') ? [] : [{ type: 'no-description' }],
        content: agent.text,
        slot: `agent:${name}`,
      })
    })
