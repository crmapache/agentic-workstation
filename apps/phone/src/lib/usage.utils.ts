import type { TFunction } from 'i18next'

import type { UsageWindowWire } from '@agentic-workstation/remote-protocol/machine-wire-types'
import type { ConversationWire } from '@agentic-workstation/remote-protocol/wire-types'
import type { ProgressBarTone } from '@agentic-workstation/ui/ProgressBar.types'
import type { GaugeStep } from '@agentic-workstation/ui/RingMeter.types'
import { fillTone, paceTone } from '@agentic-workstation/ui/RingMeter.utils'

/**
 * Лимиты на телефоне: окна аккаунта (экран аккаунтов) и показания под полем разговора - контекст
 * и окна аккаунта, на котором он идёт.
 */

/** Окно лимита словами: пять часов, неделя, неделя одной модели. */
export const windowLabel = (t: TFunction, window: UsageWindowWire): string => {
  if (window.model) return t('accounts.windows.weeklyModel', { model: window.model })

  return t(`accounts.windows.${window.group}`, { defaultValue: window.group })
}

/** Деньги за месяц у аккаунта с оплатой по расходу: «$290 of $2,500 spent». */
export const spentText = (t: TFunction, spent: NonNullable<UsageWindowWire['spent']>): string =>
  spent.limit === null
    ? t('accounts.spent', { used: spent.used })
    : t('accounts.spentOf', { used: spent.used, limit: spent.limit })

/** Сколько израсходовано, целыми процентами; больше 100 - доплата, так и показывается. */
export const percentText = (percent: number): string => `${Math.round(Math.max(0, percent))}%`

/** Доля полосы: до края, даже если доплата ушла за сотню. */
export const usageShare = (percent: number): number => Math.min(Math.max(percent / 100, 0), 1)

/**
 * Окно по часам телефона: срок сброса без разницы часов с IDE (offset - насколько часы IDE
 * впереди), а окно, чей сброс уже прошёл, - новое и пустое, а не вчерашнее, и срока у него нет.
 */
export const windowNow = (
  window: UsageWindowWire,
  now: number,
  offset: number,
): { percent: number; resetsAt: number | null } => {
  const resetsAt = window.resetsAt === null ? null : window.resetsAt - offset

  return resetsAt !== null && resetsAt <= now
    ? { percent: 0, resetsAt: null }
    : { percent: window.percent, resetsAt }
}

/**
 * Ступень окна лимита по часам телефона - темп до сброса, как у колец окна IDE: одна у показания
 * под полем разговора и полосы на экране аккаунтов (ADR 0233). Длину окна называет IDE.
 */
export const windowTone = (window: UsageWindowWire, now: number, offset: number): GaugeStep => {
  const { percent, resetsAt } = windowNow(window, now, offset)

  return paceTone(percent, resetsAt, window.span ?? null, now)
}

/** Показание под полем разговора: заполненность контекста или окно лимита аккаунта. */
export type Meter = {
  key: string
  /** Подпись в ряду: «Context», «5-hour», «Week». */
  label: string
  /** Израсходовано, проценты. */
  percent: number
  tone: ProgressBarTone
  /** Окно исчерпано, и идёт доплата: кольцо горит, процент застрял на сотне. */
  burning: boolean
  /** Когда окно сбросится, по часам телефона; null - не сказано, уже сбросилось или это контекст. */
  resetsAt: number | null
}

/**
 * Показания разговора, как кольца под полем окна IDE, и той же шкалой (`RingMeter.utils`):
 * контекст по заполненности, окна лимита его аккаунта - по темпу до сброса, длину окна называет
 * IDE. offset - насколько часы IDE впереди часов телефона.
 */
export const conversationMeters = (
  t: TFunction,
  conversation: ConversationWire,
  now: number,
  offset: number,
): Meter[] => {
  const { tokens, window: size } = conversation.context
  const context: Meter[] =
    size > 0
      ? [
          {
            key: 'context',
            label: t('conversation.meters.context'),
            percent: (tokens / size) * 100,
            tone: fillTone((tokens / size) * 100),
            burning: false,
            resetsAt: null,
          },
        ]
      : []
  const usage = conversation.usage ?? null
  const windows = (usage?.windows ?? []).map((window): Meter => {
    const { percent, resetsAt } = windowNow(window, now, offset)
    const burning = percent >= 100 && usage?.extra !== null

    return {
      key: `${window.group}|${window.model}`,
      label: windowLabel(t, window),
      percent,
      tone: burning ? 'accent' : windowTone(window, now, offset),
      burning,
      resetsAt,
    }
  })

  return [...context, ...windows]
}
