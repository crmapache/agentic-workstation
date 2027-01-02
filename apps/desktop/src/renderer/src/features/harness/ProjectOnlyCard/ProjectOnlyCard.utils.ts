import type { TFunction } from 'i18next'

import { COMPUTER_SERVER_NAME } from '@shared/computer'
import { BROWSER_SERVER_NAME } from '@shared/connectors'
import type { HookScript, CodexHookView } from '@shared/project-harness'

import { matcherGroups } from './matcher.utils'
import { HOOK_EVENTS } from './ProjectOnlyCard.constants'
import type { HookRow, HookEvent } from './ProjectOnlyCard.types'

const isHookEvent = (event: string): event is HookEvent =>
  (HOOK_EVENTS as readonly string[]).includes(event)

/** Место события в жизни чата; незнакомое - после всех. */
const placeOf = (event: string): number =>
  isHookEvent(event) ? HOOK_EVENTS.indexOf(event) : HOOK_EVENTS.length

/**
 * Хуки строками по скриптам (ADR 0320): одна команда - одна строка, сколько бы событий её ни звало.
 * Сверху - у кого событий больше, потом - кто раньше срабатывает в чате.
 */
export const hookRows = (
  hooks: readonly CodexHookView[],
  scripts: readonly HookScript[],
): HookRow[] => {
  const byCommand = new Map<string, CodexHookView[]>()

  for (const hook of hooks) {
    byCommand.set(hook.command, [...(byCommand.get(hook.command) ?? []), hook])
  }

  const rows = [...byCommand].map(([command, found]): HookRow => {
    const script = scripts.find((one) => one.command === command)

    return {
      command,
      name: script?.name ?? command,
      title: script?.title ?? null,
      hooks: found.toSorted((a, b) => placeOf(a.event) - placeOf(b.event)),
    }
  })
  const firstPlace = (row: HookRow) => Math.min(...row.hooks.map((hook) => placeOf(hook.event)))

  return rows.toSorted((a, b) => b.hooks.length - a.hooks.length || firstPlace(a) - firstPlace(b))
}

export const eventLabel = (event: string, t: TFunction): string =>
  isHookEvent(event) ? t(`harness.only.hooks.events.${event}`) : event

/** Сервер MCP именем коннектора IDE; чужой - как в правиле. */
export const serverLabel = (server: string, t: TFunction): string => {
  if (server === BROWSER_SERVER_NAME) return t('connectors.kinds.browser.name')
  if (server === COMPUTER_SERVER_NAME) return t('connectors.kinds.computer.name')

  return server
}

/** Когда срабатывает - одной строкой закрытой строки скрипта: событие и на чём, без подробностей. */
export const whenLabel = (hooks: readonly CodexHookView[], t: TFunction): string => {
  const [first] = hooks

  if (!first || hooks.length > 1) return t('harness.only.hooks.moments', { count: hooks.length })

  const groups = matcherGroups(first.matcher)
  const only = groups
    ? groups
        .map((group) => (group.server ? serverLabel(group.server, t) : group.names.join(', ')))
        .join(', ')
    : first.matcher

  return [eventLabel(first.event, t), only].filter(Boolean).join(' · ')
}
