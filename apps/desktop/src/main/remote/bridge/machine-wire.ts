import type { AccountUsage } from '@shared/account-usage'
import { moneyText, shownUsage, windowSpan } from '@shared/account-usage'
import type { AccountsState } from '@shared/accounts'
import type { Connector } from '@shared/connectors'

import type {
  UsageWire,
  AccountsWire,
  ConnectorsWire,
} from '@agentic-workstation/remote-protocol/machine-wire-types'

/**
 * Аккаунты провайдера и коннекторы IDE - телефону. Почта - целиком (ADR 0064): по маске свои
 * аккаунты на одном домене не различить. Секретов, адресов серверов и команд коннекторов здесь
 * нет вовсе.
 */

/**
 * Лимиты аккаунта числами: окна (проценты, срок и длина - чтобы телефон красил их по темпу, как
 * окно IDE) и доплата; не узнали - null. Окна одной модели, выключенные в
 * настройках панели (modelLimits), телефону не идут: он рисует то, что видит окно IDE (ADR 0178).
 */
export const usageWire = (
  usage: AccountUsage | undefined,
  modelLimits: boolean,
): UsageWire | null =>
  usage
    ? {
        windows: shownUsage(usage, modelLimits).windows.map(
          ({ group, model, percent, resetsAt, spent }) => ({
            group,
            model,
            percent,
            resetsAt,
            span: windowSpan(group),
            ...(spent && {
              spent: {
                used: moneyText(spent.used, spent.currency),
                limit: spent.limit === null ? null : moneyText(spent.limit, spent.currency),
              },
            }),
          }),
        ),
        extra: usage.extra?.percent ?? null,
        fetchedAt: usage.fetchedAt,
      }
    : null

/** Лимиты выбранного аккаунта панели - те, на которых идут её разговоры. */
export const currentUsageWire = (state: AccountsState, modelLimits: boolean): UsageWire | null =>
  usageWire(state.usage[state.current], modelLimits)

/** Аккаунты с лимитами числами: окна (проценты и срок), доплата, отказ лимита. */
export const accountsWire = (state: AccountsState, modelLimits: boolean): AccountsWire => ({
  accounts: state.accounts.map((account) => ({
    id: account.id,
    alias: account.alias,
    email: account.email,
    plan: account.plan,
    signedIn: account.signedIn,
    current: account.id === state.current,
    refusedUntil: state.refusedUntil?.[account.id] ?? null,
    usage: usageWire(state.usage[account.id], modelLimits),
  })),
})

/** Коннекторы: что за сервис, чей вход, на связи ли и сколько инструментов включено. */
export const connectorsWire = (connectors: readonly Connector[]): ConnectorsWire => ({
  connectors: connectors.map((connector) => ({
    id: connector.id,
    kind: connector.kind,
    name: connector.name,
    label: connector.label,
    account: connector.account,
    status: connector.status,
    failure: connector.failure,
    enabled: connector.enabled,
    tools: connector.tools.length,
    toolsOn: connector.tools.filter((tool) => tool.enabled).length,
  })),
})
