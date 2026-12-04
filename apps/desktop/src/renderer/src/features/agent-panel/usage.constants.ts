import { MINUTE_MS, SECOND_MS } from '@shared/time-units'

/** Окно упёрлось: дальше работа идёт только на доплате. */
export const USAGE_FULL_PERCENT = 100

/**
 * Как часто окно просит освежить лимиты: экран аккаунтов - пока открыт, индикатор у
 * поля - всё время. Главный процесс всё равно спрашивает каждый аккаунт не чаще своего
 * шага, так что просьба ничего не стоит.
 */
export const ACCOUNTS_USAGE_REFRESH_MS = MINUTE_MS
export const PANEL_USAGE_REFRESH_MS = 2 * MINUTE_MS

/** Как часто тикают часы «сброс через»: время на экране - в минутах. */
export const USAGE_TICK_MS = 30 * SECOND_MS

/** Цифры старше этого подписываются, когда их сняли: сервер давно не отвечал. */
export const USAGE_STALE_MS = 10 * MINUTE_MS

/** Сколько недельного окна «положено» на день при ровном темпе (14% - чтобы к седьмому остался запас). */
export const WEEK_DAILY_BUDGET = 14
