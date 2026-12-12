import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import { maskUrl, maskArgs } from '../../claude/tools/secret-mask'
import type { FoundItem, IdeConnector } from './found-item'
import { foundItem } from './found-item'
import { isRecord } from './harness-files'

/** Серверы MCP одного файла: { имя: описание сервера } в любом из форматов провайдеров. */
export type McpBlock = {
  provider: ProviderId
  level: HarnessLevel
  label: string
  file: string
  servers: unknown
  inactive: HarnessInactive | null
}

const words = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : typeof value === 'string'
      ? [value]
      : []

/**
 * Чем сервер работает - без ключей: команда с замаскированными аргументами или адрес без
 * запроса. Окружение и заголовки не берутся вовсе: там и живут ключи.
 */
const launchOf = (server: Record<string, unknown>): string => {
  const url = [server['url'], server['serverUrl'], server['httpUrl']].find(
    (value): value is string => typeof value === 'string',
  )

  if (url) return maskUrl(url)

  return maskArgs([...words(server['command']), ...words(server['args'])]).join(' ')
}

const isOff = (server: Record<string, unknown>): boolean =>
  server['disabled'] === true || server['enabled'] === false

/** Серверы MCP файла: каждый - свой элемент, одноимённые перекрываются по старшинству. */
export const mcpItems = (block: McpBlock): FoundItem[] =>
  isRecord(block.servers)
    ? Object.entries(block.servers).flatMap(([name, value]) => {
        if (!isRecord(value)) return []

        const launch = launchOf(value)
        const tools = [...words(value['enabled_tools']), ...words(value['enabledTools'])]

        return [
          foundItem({
            provider: block.provider,
            level: block.level,
            kind: 'mcp',
            name,
            group: block.label,
            file: block.file,
            trigger: { type: 'tools' },
            rawDescription: launch,
            inactive: block.inactive ?? (isOff(value) ? { reason: 'disabled' } : null),
            content: [
              `MCP server "${name}"`,
              `Runs: ${launch || 'unknown'}`,
              tools.length ? `Only tools: ${tools.join(', ')}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
            slot: `mcp:${name}`,
          }),
        ]
      })
    : []

/** Коннекторы IDE в проекте (ADR 0029): у каждого провайдера - его уровень IDE. */
export const connectorItems = (
  provider: ProviderId,
  connectors: readonly IdeConnector[],
): FoundItem[] =>
  connectors.map((connector) =>
    foundItem({
      provider,
      level: 'ide',
      kind: 'mcp',
      name: connector.serverName,
      trigger: { type: 'tools' },
      rawDescription: connector.description || connector.kind,
      content: [
        `Agentic Workstation connector "${connector.serverName}" (${connector.kind})`,
        connector.description && `Person's description: ${connector.description}`,
        connector.instructions && `Instructions in this project: ${connector.instructions}`,
        `Tools: ${connector.tools.join(', ') || 'none'}`,
      ]
        .filter(Boolean)
        .join('\n'),
      slot: `mcp:${connector.serverName}`,
    }),
  )
