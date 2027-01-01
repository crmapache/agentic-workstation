import type { TFunction } from 'i18next'

import type { UsageWindow, AccountUsage } from '@shared/account-usage'
import { WEEK_MS, moneyText, windowSpan, SPEND_GROUP } from '@shared/account-usage'
import type { ClockFormat } from '@shared/clock'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@shared/time-units'

import type { GaugeStep, RingMeterTone } from '@agentic-workstation/ui/RingMeter.types'
import { overTone, paceTone } from '@agentic-workstation/ui/RingMeter.utils'
import type { TooltipRow, TooltipTone, TooltipDetails } from '@agentic-workstation/ui/Tooltip.types'

import { clockLabel, daysBetween, weekdayClockLabel } from '../../lib/dates.utils'
import type { UsageRing } from './panel.types'
import { USAGE_STALE_MS, WEEK_DAILY_BUDGET, USAGE_FULL_PERCENT } from './usage.constants'

/** Процент окна сейчас: сброс уже прошёл - окно новое и пустое, а не вчерашнее. */
export const windowPercent = (window: UsageWindow, now: number): number =>
  window.resetsAt !== null && window.resetsAt <= now ? 0 : window.percent

/**
 * Ступень окна лимита - по темпу до сброса: одна у кольца под полем и полосы на экране аккаунтов
 * (ADR 0233). Полоса по голому проценту красила зелёным 58% пяти часов за полчаса, а кольцо того
 * же окна рядом стояло красным.
 */
export const windowTone = (window: UsageWindow, now: number): GaugeStep =>
  paceTone(windowPercent(window, now), window.resetsAt, windowSpan(window.group), now)

/**
 * Ключ показания окна под полем ввода - по нему окно прячут в настройках (hiddenMeters):
 * группа и модель, «session», «weekly», «weekly:Fable». Одно окно у каждого аккаунта
 * называется одинаково, так что спрятанное остаётся спрятанным и после смены аккаунта.
 */
export const meterKey = (window: UsageWindow): string =>
  window.model ? `${window.group}:${window.model}` : window.group

/** Окна всего тарифа: пять часов, неделя и месяц (у Kimi Code). */
const PLAN_WIDE_GROUPS: ReadonlySet<string> = new Set(['session', 'weekly', 'monthly'])

/** Окно всего тарифа, а не одной модели: оно останавливает работу целиком. */
const isPlanWide = (window: UsageWindow) =>
  window.model === '' && PLAN_WIDE_GROUPS.has(window.group)

/** Деньги окна: «$290 of $2,500», без предела - «$290»; у окон тарифа - пусто. */
export const spentText = ({ spent }: UsageWindow, t: TFunction): string => {
  if (!spent) return ''

  const used = moneyText(spent.used, spent.currency)

  return spent.limit === null
    ? used
    : t('agentPanel.usage.spentOf', { used, limit: moneyText(spent.limit, spent.currency) })
}

/** Подпись окна: «5-hour», «Week», «Week · Fable», «Month», «This month» (деньги). */
export const windowLabel = (window: UsageWindow, t: TFunction): string => {
  if (window.group === 'session') return t('agentPanel.usage.session')
  if (window.group === 'weekly' && window.model) {
    return t('agentPanel.usage.weeklyModel', { model: window.model })
  }
  if (window.group === 'weekly') return t('agentPanel.usage.weekly')
  if (window.group === 'monthly' && !window.model) return t('agentPanel.usage.monthly')
  if (window.group === SPEND_GROUP) return t('agentPanel.usage.spend')

  return window.model ? `${window.group} · ${window.model}` : window.group
}

/** Сколько осталось: «3d 4h», «2h 05m», «12m». Меньше минуты - минута: часы тикают раз в 30 с. */
export const formatRemaining = (ms: number): string => {
  const pad = (value: number) => String(value).padStart(2, '0')

  if (ms >= DAY_MS) return `${Math.floor(ms / DAY_MS)}d ${Math.floor((ms % DAY_MS) / HOUR_MS)}h`
  if (ms >= HOUR_MS) {
    return `${Math.floor(ms / HOUR_MS)}h ${pad(Math.floor((ms % HOUR_MS) / MINUTE_MS))}m`
  }

  return `${Math.max(1, Math.ceil(ms / MINUTE_MS))}m`
}

/** Самое занятое окно тарифа - его процент стоит на индикаторе у поля. */
export const busiestWindow = (usage: AccountUsage, now: number): UsageWindow | null =>
  usage.windows
    .filter(isPlanWide)
    .reduce<UsageWindow | null>(
      (best, window) =>
        best && windowPercent(best, now) >= windowPercent(window, now) ? best : window,
      null,
    )

/** Сброс упёршихся окон тарифа: упёрлись оба - поздний; доплата или сброс не назван - null. */
const windowsAgainAt = (usage: AccountUsage, now: number): number | null => {
  if (usage.extra) return null

  const resets = usage.windows
    .filter((window) => isPlanWide(window) && windowPercent(window, now) >= USAGE_FULL_PERCENT)
    .map((window) => window.resetsAt)

  if (resets.length === 0 || resets.some((reset) => reset === null)) return null

  return Math.max(...resets.filter((reset) => reset !== null))
}

/**
 * Когда аккаунт снова примет работу: по упёршимся окнам тарифа (доплата - ждать нечего) и по
 * отказу лимита самого CLI (`refusedUntil`), позднее из двух. Отказ - слово сервера, а не
 * расчёт: он в силе и при доплате, и когда цифры окон отстали.
 */
export const availableAgainAt = (
  usage: AccountUsage,
  now: number,
  refusedUntil?: number,
): number | null => {
  const byWindows = windowsAgainAt(usage, now)

  if (refusedUntil === undefined || refusedUntil <= now) return byWindows

  return Math.max(refusedUntil, byWindows ?? refusedUntil)
}

/**
 * Сколько недели «положено» израсходовать к сегодняшнему дню: бледная дуга под яркой.
 * Пока яркая короче - идём по плану. Сброс не назван - темпа нет.
 */
export const weekBudget = (resetsAt: number | null, now: number): number | null => {
  if (resetsAt === null) return null

  const day = Math.floor(Math.max(0, now - (resetsAt - WEEK_MS)) / DAY_MS) + 1

  return Math.min(day * WEEK_DAILY_BUDGET, USAGE_FULL_PERCENT)
}

/** Когда сброс по часам: сегодня - «8:00 PM», в другой день - «Sun 8:00 PM» (формат IDE). */
const resetClock = (resetsAt: number, now: number, format: ClockFormat): string =>
  daysBetween(now, resetsAt) === 0
    ? clockLabel(resetsAt, format)
    : weekdayClockLabel(resetsAt, format)

/** Ступень кольца - тон справки; доплата и «без оценки» - не ступени, их не красим. */
const gaugeTone = (tone: RingMeterTone): TooltipTone | undefined =>
  tone === 'accent' || tone === 'neutral' ? undefined : tone

/**
 * Строки темпа недели: сколько положено к сегодняшнему дню и запас или перерасход против
 * этого - разность той же цифры, что видна на кольце бледной дугой.
 */
const paceRows = (percent: number, pace: number, t: TFunction): TooltipRow[] => {
  const over = percent - pace

  return [
    {
      key: 'pace',
      label: t('agentPanel.usage.tip.evenPace'),
      value: t('agentPanel.usage.percent', { value: pace }),
      aside: t('agentPanel.usage.tip.byToday'),
    },
    over > 0
      ? {
          key: 'over',
          label: t('agentPanel.usage.tip.over'),
          value: t('agentPanel.usage.tip.overValue', { value: over }),
          tone: overTone(over),
        }
      : {
          key: 'reserve',
          label: t('agentPanel.usage.tip.reserve'),
          value: t('agentPanel.usage.percent', { value: -over }),
          tone: 'success',
        },
  ]
}

/**
 * Справка кольца: процент у заголовка цветом темпа, под ним - через сколько сброс и в
 * котором часу, у недели - ровный темп и запас против него. Внизу - доплата у горящего
 * кольца и давность цифр, если сервер давно не отвечал.
 */
const ringDetails = (
  ring: Omit<UsageRing, 'details'>,
  window: UsageWindow,
  usage: AccountUsage,
  now: number,
  t: TFunction,
  format: ClockFormat,
): TooltipDetails => {
  const { resetsAt } = window
  const spent = spentText(window, t)
  const percent = Math.round(ring.value)
  const age = now - usage.fetchedAt
  const extra =
    ring.burning && usage.extra
      ? usage.extra.percent === null
        ? t('agentPanel.usage.extra')
        : t('agentPanel.usage.extraPercent', { value: Math.round(usage.extra.percent) })
      : ''
  const stale =
    age > USAGE_STALE_MS ? t('agentPanel.usage.updated', { time: formatRemaining(age) }) : ''
  const reset: TooltipRow[] =
    resetsAt !== null && resetsAt > now
      ? [
          {
            key: 'reset',
            label: t('agentPanel.usage.tip.resetsIn'),
            value: formatRemaining(resetsAt - now),
            aside: resetClock(resetsAt, now, format),
          },
        ]
      : []

  return {
    value: t('agentPanel.usage.percent', { value: percent }),
    tone: gaugeTone(ring.tone),
    rows: [
      ...(spent ? [{ key: 'spent', label: t('agentPanel.usage.tip.spent'), value: spent }] : []),
      ...reset,
      ...(ring.pace === null ? [] : paceRows(percent, ring.pace, t)),
    ],
    note: [extra, stale].filter(Boolean).join(' ') || undefined,
  }
}

/**
 * Кольца лимитов в порядке окон сервера (как в ACC: пять часов, неделя, неделя модели).
 * Тон - по темпу до сброса, у недель - бледная дуга ровного темпа; у окна, чью длину
 * панель не знает, - только по пределу. У денег за месяц рядом с кольцом сумма, а не процент:
 * аккаунт платит за каждый ход, и это должно быть видно до отправки. Окно, которое упёрлось, пока идёт доплата, -
 * горящее кольцо без цифры: его процент застрял на ста и ничего не говорит. Подсказка -
 * справкой (details), строкой (hint) - для скринридера.
 */
export const usageRings = (
  usage: AccountUsage,
  now: number,
  t: TFunction,
  format: ClockFormat,
): UsageRing[] =>
  usage.windows.map((window) => {
    const isWeek = window.group === 'weekly'
    const value = windowPercent(window, now)
    const pace = isWeek ? weekBudget(window.resetsAt, now) : null
    const left = window.resetsAt !== null ? window.resetsAt - now : 0
    const label = windowLabel(window, t)
    const { spent } = window
    const percent = t('agentPanel.usage.percent', { value: Math.round(value) })
    const lines = [
      t('agentPanel.usage.ringHint', { label, value: Math.round(value) }),
      spentText(window, t),
      left > 0 ? t('agentPanel.usage.resetsIn', { time: formatRemaining(left) }) : '',
      pace !== null ? t('agentPanel.usage.paceBudget', { value: pace }) : '',
    ]
    const ring = {
      key: meterKey(window),
      label,
      value,
      pace,
      tone: windowTone(window, now),
      text: spent ? moneyText(spent.used, spent.currency) : percent,
      burning: usage.extra !== null && value >= USAGE_FULL_PERCENT,
      hint: lines.filter(Boolean).join(' · '),
    }

    return { ...ring, details: ringDetails(ring, window, usage, now, t, format) }
  })
