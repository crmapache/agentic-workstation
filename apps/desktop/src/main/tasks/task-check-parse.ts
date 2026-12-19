import { isRecord } from '@shared/records'
import type {
  TaskCheck,
  TaskSpend,
  TaskCheckState,
  TaskCheckBrowser,
  TaskInstructions,
} from '@shared/tasks'
import {
  NO_CHECK,
  NO_SPEND,
  NO_CHECK_STATE,
  DAILY_BUDGET_MAX,
  CHECK_ORIGINS_MAX,
  CHECK_TIMEOUT_MAX,
  CHECK_TIMEOUT_MIN,
  TASK_INSTRUCTIONS,
  CHECK_TIMEOUT_DEFAULT,
} from '@shared/tasks'

import { text, clamp, number } from './task-parse-values'

/**
 * Поля задания для фоновой работы (ADR 0241, 0242, 0244): проверка перед запуском, её итог,
 * инструкции прогона, потолок и трата за день. Чужое и битое - значением по умолчанию.
 */

/** Команда проверки - одна строка оболочки или скрипт; длиннее - уже файл в проекте. */
export const CHECK_COMMAND_MAX = 4000

const PROFILE_MAX = 200
const DETAIL_MAX = 2000

/** Адрес как origin `https://host[:port]`; не http(s) и не адрес - null. */
export const originOf = (value: string): string | null => {
  const said = value.trim()

  if (!said) return null

  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(said) ? said : `https://${said}`)

    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null
  } catch {
    return null
  }
}

/** Адреса браузера как их назвали: годные - origin, негодные - null. */
const listedOrigins = (raw: Record<string, unknown>): (string | null)[] =>
  (Array.isArray(raw['origins']) ? raw['origins'] : []).map((one) =>
    typeof one === 'string' ? originOf(one) : null,
  )

/**
 * Браузер проверки. Годность адресов (http(s), не больше CHECK_ORIGINS_MAX) проверяет
 * `checkProblem` при сохранении, а с диска негодное просто отбрасывается.
 */
const browserOf = (raw: unknown): TaskCheckBrowser | null => {
  if (!isRecord(raw)) return null

  const origins = [...new Set(listedOrigins(raw).filter((one) => one !== null))]

  return {
    profile: text(raw['profile'], PROFILE_MAX).trim(),
    origins: origins.slice(0, CHECK_ORIGINS_MAX),
  }
}

export const checkOf = (raw: unknown): TaskCheck => {
  if (!isRecord(raw)) return NO_CHECK

  const command = text(raw['command'], CHECK_COMMAND_MAX).trim()

  return {
    command,
    timeoutSec: clamp(
      raw['timeoutSec'],
      CHECK_TIMEOUT_MIN,
      CHECK_TIMEOUT_MAX,
      CHECK_TIMEOUT_DEFAULT,
    ),
    browser: command ? browserOf(raw['browser']) : null,
  }
}

/**
 * Годится ли проверка из окна или от модели: адреса браузера - только http(s), каждый понят и
 * их не больше CHECK_ORIGINS_MAX, а браузер без единого адреса - не браузер.
 */
export const checkProblem = (raw: unknown): boolean => {
  if (!isRecord(raw) || !isRecord(raw['browser'])) return false

  const listed = listedOrigins(raw['browser'])

  return listed.length === 0 || listed.length > CHECK_ORIGINS_MAX || listed.includes(null)
}

export const checkStateOf = (raw: unknown): TaskCheckState => {
  if (!isRecord(raw)) return NO_CHECK_STATE

  const outcome = raw['outcome']

  return {
    at: number(raw['at']),
    outcome: outcome === 'quiet' || outcome === 'work' || outcome === 'failed' ? outcome : null,
    detail: text(raw['detail'], DETAIL_MAX),
    failing: raw['failing'] === true,
    sinceAt: number(raw['sinceAt']),
  }
}

export const instructionsOf = (raw: unknown): TaskInstructions =>
  TASK_INSTRUCTIONS.find((one) => one === raw) ?? 'full'

/** Потолок в день: центами, не больше DAILY_BUDGET_MAX; не число и не больше нуля - без потолка. */
export const dailyBudgetOf = (raw: unknown): number => {
  const usd = number(raw)

  return usd > 0 ? Math.min(DAILY_BUDGET_MAX, Math.max(0.01, Math.round(usd * 100) / 100)) : 0
}

export const spendOf = (raw: unknown): TaskSpend => {
  if (!isRecord(raw)) return NO_SPEND

  const day = text(raw['day'], 10)

  return /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? { day, usd: Math.max(0, number(raw['usd'])), capped: raw['capped'] === true }
    : NO_SPEND
}

/** Та же ли проверка: команда, таймаут и браузер. Другая - прежний итог к ней не относится. */
export const sameCheck = (left: TaskCheck, right: TaskCheck): boolean =>
  JSON.stringify(left) === JSON.stringify(right)

/**
 * Ключ сбоя: заголовок без чисел, UUID и шестнадцатеричных адресов. Время, номер запроса, счётчик
 * и адрес объекта в stderr («object at 0x10a3b2c50») не делают ту же ошибку новой - повтор
 * заменяет уведомление, а не шлёт второе.
 */
export const failureKey = (detail: string): string =>
  (detail.split('\n')[0] ?? '')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')
    .replace(/0x[0-9a-f]+/gi, '#')
    .replace(/\b[0-9a-f]{8,}\b/gi, '#')
    .replace(/\d+/g, '#')
    .trim()
