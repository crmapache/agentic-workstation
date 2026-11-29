import type { UsageWindow, AccountUsage } from '@shared/account-usage'

import type { CliMessage } from '../cli/cli-messages'
import { numberField, recordField, stringField } from '../cli/cli-messages'

/** Что CLI сказал об окне тарифа: окно экрана, упёрлось ли оно и когда сбросится (мс). */
export type LimitVerdict = { group: string; rejected: boolean; resetsAt: number | null }

/** Окно, в которое CLI упёрся: полное до сброса; heardAt - когда это стало известно. */
export type LimitHit = { resetsAt: number; heardAt: number }

/** Окна CLI (`rateLimitType`, `unifiedWindows`) - окна экрана: пять часов и неделя тарифа. */
const GROUP_OF_WINDOW: ReadonlyMap<string, string> = new Map([
  ['five_hour', 'session'],
  ['seven_day', 'weekly'],
])

/** Полное окно: столько процентов показывает упёршееся. */
const FULL_PERCENT = 100

/** Порядок окон тарифа на экране: пять часов, неделя, потом окна моделей. */
const rankOf = (window: UsageWindow) =>
  window.model ? 2 : window.group === 'session' ? 0 : window.group === 'weekly' ? 1 : 2

const secondsToMs = (value: number) => (value > 0 ? value * 1000 : null)

/**
 * Слово CLI об окнах в строке `rate_limit_event` (2.1.331): у каждого окна `unifiedWindows` - свой
 * статус, верхние поля - о том окне, что сейчас ограничивает. `rejected` - сервер отказал по этому
 * окну, оно исчерпано, какие бы проценты ни несли заголовки: отказ - решение самого ограничителя,
 * а проценты в заголовке отстают (было 93% при отказе, а claude.ai - 100%).
 */
export const limitVerdicts = (message: CliMessage): LimitVerdict[] => {
  const info = recordField(message, 'rate_limit_info')
  const windows = recordField(info, 'unifiedWindows')
  const verdicts = new Map<string, LimitVerdict>()

  for (const [window, group] of GROUP_OF_WINDOW) {
    const status = stringField(recordField(windows, window), 'status').toLowerCase()

    if (!status) continue

    const resetsAt = secondsToMs(numberField(recordField(windows, window), 'resetsAt'))

    verdicts.set(group, { group, rejected: status === 'rejected', resetsAt })
  }

  const group = GROUP_OF_WINDOW.get(stringField(info, 'rateLimitType'))
  const status = stringField(info, 'status').toLowerCase()

  if (group && status && !verdicts.has(group)) {
    const resetsAt = secondsToMs(numberField(info, 'resetsAt'))

    verdicts.set(group, { group, rejected: status === 'rejected', resetsAt })
  }

  return [...verdicts.values()]
}

/**
 * Упёршиеся окна аккаунта после нового слова CLI: отказ ставит окно, «можно» - снимает. Отказ без
 * сброса не ставится: снять его было бы нечем, и окно залипло бы полным до перезапуска IDE.
 */
export const nextHits = (
  hits: ReadonlyMap<string, LimitHit>,
  verdicts: readonly LimitVerdict[],
  now: number,
): Map<string, LimitHit> => {
  const next = new Map(hits)

  for (const { group, rejected, resetsAt } of verdicts) {
    if (!rejected) next.delete(group)
    else if (resetsAt !== null) next.set(group, { resetsAt, heardAt: now })
  }

  return next
}

/** Одинаковы ли окна по сути: та же группа и тот же сброс (время слова не в счёт). */
export const sameHits = (
  left: ReadonlyMap<string, LimitHit>,
  right: ReadonlyMap<string, LimitHit>,
): boolean =>
  left.size === right.size &&
  [...left].every(([group, hit]) => right.get(group)?.resetsAt === hit.resetsAt)

/**
 * Расход с упёршимися окнами: такое окно полное до своего сброса, даже если цифры отстали
 * (подставленные из заголовков, снятые до отказа). Окно, которого в цифрах нет, добавляется.
 * Сброс прошёл - отказ больше не в силе. Цифр нет вовсе - расход из одних отказов.
 */
export const withHits = (
  usage: AccountUsage | undefined,
  hits: ReadonlyMap<string, LimitHit> | undefined,
  now: number,
): AccountUsage | undefined => {
  const live = [...(hits ?? [])].filter(([, hit]) => hit.resetsAt > now)

  if (live.length === 0) return usage

  const windows = [...(usage?.windows ?? [])]

  for (const [group, hit] of live) {
    const at = windows.findIndex((window) => window.group === group && !window.model)
    const known = windows[at]
    const full: UsageWindow = {
      group,
      model: '',
      percent: Math.max(known?.percent ?? 0, FULL_PERCENT),
      resetsAt: hit.resetsAt,
      severity: 'critical',
    }

    if (known) windows[at] = full
    else windows.push(full)
  }

  return {
    windows: windows.sort((left, right) => rankOf(left) - rankOf(right)),
    extra: usage?.extra ?? null,
    fetchedAt: usage?.fetchedAt ?? Math.max(...live.map(([, hit]) => hit.heardAt)),
  }
}
