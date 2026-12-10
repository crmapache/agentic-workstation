import { DAY_MS, HOUR_MS } from './time-units'

/**
 * Лимиты подписки по аккаунту (ADR 0009): окна расхода, как их называет сервер провайдера
 * (у Claude - ответ CLI на `get_usage`, у Codex - лимиты аккаунта), и доплата сверх тарифа.
 */

/** Окно лимита: пять часов, неделя, неделя одной модели. */
export type UsageWindow = {
  /** session - пять часов, weekly - неделя; прочее - как назвал сервер. */
  group: string
  /** Модель окна (Fable) - у недели одной модели; пусто - окно всего тарифа. */
  model: string
  /** Сколько израсходовано, проценты; бывает больше 100 при доплате. */
  percent: number
  /** Когда окно сбросится (мс); null - сервер не сказал. */
  resetsAt: number | null
  /** Насколько близко к пределу словами сервера: normal, warning, critical. */
  severity: string
}

/** Расход аккаунта: окна, доплата (если включена) и когда цифры сняты с сервера (мс). */
export type AccountUsage = {
  windows: UsageWindow[]
  /** Доплата сверх тарифа включена: сколько от месячного предела потрачено; null - не сказано. */
  extra: { percent: number | null } | null
  fetchedAt: number
}

/** Окно одной модели (неделя Fable), а не всего тарифа: работу целиком оно не останавливает. */
export const isModelWindow = (window: Pick<UsageWindow, 'model'>): boolean => window.model !== ''

/**
 * Лимиты такими, какими их видит человек: без окон одной модели, если он их спрятал
 * (`PanelPrefs.modelLimits`, ADR 0178). Одно правило у окна IDE и у телефона. Цифры аккаунта
 * при этом не меняются: выключатель прячет строки, а не данные.
 */
export const shownUsage = (usage: AccountUsage, modelLimits: boolean): AccountUsage =>
  modelLimits
    ? usage
    : { ...usage, windows: usage.windows.filter((window) => !isModelWindow(window)) }

/** Длина окон тарифа. Месяц (окно Kimi Code) - от сброса до сброса тридцать дней: календарь темпу не нужен. */
export const FIVE_HOUR_MS = 5 * HOUR_MS
export const WEEK_MS = 7 * DAY_MS
export const MONTH_MS = 30 * DAY_MS

/**
 * Длина окна по имени - по ней считается ровный темп до сброса; незнакомое окно - null, у него
 * только предел. Телефону её называет IDE (`UsageWindowWire.span`): имён окон он не знает.
 */
export const windowSpan = (group: string): number | null =>
  group === 'session'
    ? FIVE_HOUR_MS
    : group === 'weekly'
      ? WEEK_MS
      : group === 'monthly'
        ? MONTH_MS
        : null
