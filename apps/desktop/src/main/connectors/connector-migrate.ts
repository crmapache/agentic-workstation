import { randomUUID } from 'node:crypto'

import type { BuiltInKind } from '@shared/connector-kinds'
import { BUILT_IN_KINDS } from '@shared/connector-kinds'
import {
  isCustomKind,
  VAULT_SERVER_NAME,
  WORKSTATION_SERVER_NAME,
  NOTIFICATIONS_SERVER_NAME,
} from '@shared/connectors'

import type { Vault } from '../storage/vault'
import { newConnector } from './connector-add'
import { commandForStore } from './connector-command'
import type { ConnectorRegistry } from './connector-registry'
import { SecretsOf, typeSecretsKey, definitionSecrets } from './connector-secrets'
import { blankConnector } from './connector-store'
import type { StoredConnector } from './connector-store'
import { planTypes } from './connector-types'
import { publicUrl } from './connector-url'
import { asPlaywright } from './kinds/playwright'

/**
 * Реестр прежних версий: ключ в аргументах команды или в пути адреса лежал в нём открытым
 * текстом. Он переезжает в хранилище, в реестре остаётся маска. Без шифрования ничего не
 * трогается: стереть ключ из реестра, не сохранив его, значило бы сломать коннектор.
 */
export const moveSecretsToVault = async (registry: ConnectorRegistry, vault: Vault) => {
  if (!vault.available) return

  for (const connector of registry.connectors) {
    const secrets = new SecretsOf(vault, connector.id)
    const { command, url } = connector

    if (connector.kind === 'command' && command) {
      const { stored, secret } = commandForStore(command, command, command.cwd)

      if (secret) {
        if (!secrets.read().command) await secrets.update({ command: secret })

        await registry.update(connector.id, { command: stored })
      }
    }

    if (connector.kind === 'mcp' && url && publicUrl(url) !== url) {
      if (!secrets.read().url) await secrets.update({ url })

      await registry.update(connector.id, { url: publicUrl(url) })
    }
  }
}

/**
 * Реестр до ADR 0034: у своих коннекторов не было типа. Они его получают (planTypes),
 * секреты того, чем работает первый коннектор типа, становятся образцом. Одной записью
 * реестра: наполовину перенесённым он на диске не останется. Без шифрования секреты не
 * сравниваются и не копируются: одинаковые по реестру команды с разными ключами тогда
 * сольются в тип, но каждый коннектор работает со своими секретами, как и раньше.
 */
export const assignCustomTypes = async (
  registry: ConnectorRegistry,
  vault: Vault,
  newId: () => string,
) => {
  const loose = registry.connectors.filter(
    (connector) => isCustomKind(connector.kind) && !connector.typeId,
  )

  if (!loose.length) return

  const secretsOf = (id: string) => (vault.available ? new SecretsOf(vault, id).read() : {})
  const definition = (connector: StoredConnector) =>
    JSON.stringify([
      connector.kind,
      connector.url,
      connector.auth,
      connector.transport,
      connector.command,
      connector.spec,
      definitionSecrets(secretsOf(connector.id)),
    ])
  const plan = planTypes(loose, definition, newId)

  for (const [typeId, connectorId] of plan.secretsFrom) {
    const secrets = definitionSecrets(secretsOf(connectorId))

    if (Object.keys(secrets).length) {
      await new SecretsOf(vault, typeId, typeSecretsKey(typeId)).update(secrets)
    }
  }

  await registry.reshape({ types: plan.types, patches: plan.patches })
}

/**
 * Свои команды, которые на деле Playwright MCP, становятся встроенным Playwright (ADR 0035,
 * asPlaywright). Свой тип, у которого после этого не осталось подключений, уходит вместе с
 * образцом. Без шифрования секретов команды не узнать - перенос ждёт следующего запуска.
 */
export const adoptPlaywright = async (registry: ConnectorRegistry, vault: Vault) => {
  if (!vault.available) return

  const patches = new Map<string, StoredConnector>()

  for (const connector of registry.connectors) {
    const adopted = asPlaywright(connector, new SecretsOf(vault, connector.id).read())

    if (adopted) patches.set(connector.id, adopted)
  }

  if (!patches.size) return

  const dropTypes = new Set(
    [...patches.values()]
      .map((connector) => registry.find(connector.id)?.typeId ?? null)
      .filter((typeId): typeId is string => typeId !== null)
      .filter((typeId) =>
        registry.connectionsOf(typeId).every((connector) => patches.has(connector.id)),
      ),
  )

  await registry.reshape({ dropTypes, patches })

  for (const typeId of dropTypes) {
    await vault.forgetPrefix(typeSecretsKey(typeId)).catch(() => undefined)
  }
}

/** Встроенный коннектор: имя его сервера и подпись подключения - у каждого встроенного вида. */
const BUILT_INS: Record<BuiltInKind, { serverName: string; label: string }> = {
  notifications: { serverName: NOTIFICATIONS_SERVER_NAME, label: 'Agentic Workstation' },
  // Подпись пустая: имя типа на плитке и есть «Agentic Workstation».
  workstation: { serverName: WORKSTATION_SERVER_NAME, label: '' },
  vault: { serverName: VAULT_SERVER_NAME, label: '' },
}

/**
 * Встроенные коннекторы, которые есть всегда (BUILT_IN_KINDS): уведомления IDE (ADR 0069), сама
 * IDE (ADR 0090) и хранилище секретов (ADR 0168). Нет в реестре - заводятся, во всех проектах.
 * Человек может выключить их или сузить проекты, но не удалить: удалённый вернулся бы на
 * следующем запуске, а окно кнопки удаления не даёт.
 */
export const ensureBuiltIns = async (registry: ConnectorRegistry, newId: () => string) => {
  for (const kind of BUILT_IN_KINDS) {
    const builtIn = BUILT_INS[kind]

    if (registry.connectors.some((connector) => connector.kind === kind)) continue

    // Имя занято своим сервером человека - встроенный встаёт рядом с меткой.
    const serverName = registry.serverNames().has(builtIn.serverName)
      ? `${builtIn.serverName}-ide`
      : builtIn.serverName

    await registry.add(blankConnector({ id: newId(), kind, label: builtIn.label, serverName }))
  }
}

/**
 * Чистая установка (реестра на диске ещё не было): Computer Use сразу включён (ADR 0176). Это не
 * встроенный - человек выключает и удаляет его, как добавленный сам, и он не возвращается: реестр
 * уже есть. Browser и Walkthrough не заводятся: Browser без расширения, которое человек ставит в
 * Chrome сам, не работает, а Walkthrough стоит на нём. Собирается тем же newConnector, что и
 * кнопка каталога: подпись (Mac, Windows) и имя сервера - одни.
 */
export const seedFreshInstall = async (registry: ConnectorRegistry, newId: () => string) => {
  if (registry.connectors.some((connector) => connector.kind === 'computer')) return

  const taken = { servers: registry.serverNames(), bases: registry.serverBases() }
  const computer = newConnector({ kind: 'computer' }, { connector: newId(), type: newId() }, taken)

  if (typeof computer !== 'string') await registry.add(computer.connector)
}

/**
 * Все переносы прежнего реестра при загрузке, по порядку: ключи - в хранилище, своя команда
 * Playwright - встроенным Playwright (ADR 0035), остальные свои коннекторы - своими типами
 * (ADR 0034), встроенные - на место, а на чистой установке (fresh) - коннекторы по умолчанию.
 * Сбой одного переноса не мешает следующим и загрузке.
 */
export const migrateRegistry = async (
  registry: ConnectorRegistry,
  vault: Vault,
  { fresh }: { fresh: boolean },
) => {
  await moveSecretsToVault(registry, vault).catch((error: unknown) => {
    console.warn('[connectors] ключи из реестра не перенесены в хранилище', error)
  })
  await adoptPlaywright(registry, vault).catch((error: unknown) => {
    console.warn('[connectors] команды Playwright не перенесены', error)
  })
  await assignCustomTypes(registry, vault, randomUUID).catch((error: unknown) => {
    console.warn('[connectors] свои коннекторы не получили типы', error)
  })
  await ensureBuiltIns(registry, randomUUID).catch((error: unknown) => {
    console.warn('[connectors] встроенные коннекторы не заведены', error)
  })

  if (!fresh) return

  await seedFreshInstall(registry, randomUUID).catch((error: unknown) => {
    console.warn('[connectors] коннекторы чистой установки не заведены', error)
  })
}
