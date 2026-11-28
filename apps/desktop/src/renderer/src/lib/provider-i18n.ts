import i18next from 'i18next'
import type { i18n } from 'i18next'

import type { ProviderId } from '@shared/providers'

/**
 * Из чего собираются переводы провайдеров: общие строки окна, имя каждого провайдера
 * ({{agent}}, {{cli}}) и его собственные строки там, где он говорит иначе, чем Claude.
 */
export type ProviderLocales = {
  base: Record<string, unknown>
  words: Record<ProviderId, { agent: string; cli: string }>
  overrides: Record<ProviderId, object>
}

let locales: ProviderLocales | null = null

const instances = new Map<ProviderId, i18n>()

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Общие строки, поверх которых легли строки провайдера; общие не меняются. */
export const withOverrides = (
  base: Record<string, unknown>,
  over: Record<string, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(base).map(([key, value]) => {
      const own = over[key]

      if (isRecord(value) && isRecord(own)) return [key, withOverrides(value, own)]

      return [key, own ?? value]
    }),
  )

/**
 * Переводы окна для провайдеров - раз на старте окна (app/i18n.ts): сам lib файлов переводов не
 * импортирует (граница частей), их подключает app.
 */
export const provideLocales = (value: ProviderLocales): void => {
  locales = value
  instances.clear()
}

/**
 * Переводы провайдера (ADR 0083): общие строки с его именем ({{agent}}, {{cli}}) и его
 * собственные. Ими говорит его панель, а формы, где выбирают его режим (сценарий, задание), берут
 * отсюда его слова: один режим у провайдеров зовётся по-разному. Панели смонтированы разом,
 * поэтому у каждой свой экземпляр i18next, а не переключение общего. Claude - общий экземпляр
 * окна: его имя там по умолчанию (app/i18n.ts).
 */
export const providerI18n = (provider: ProviderId): i18n => {
  if (provider === 'claude') return i18next

  const known = instances.get(provider)

  if (known) return known
  if (!locales) throw new Error('Переводы провайдеров не заданы: app/i18n.ts не загружен')

  const instance = i18next.createInstance()

  void instance.init({
    lng: 'en',
    fallbackLng: 'en',
    initAsync: false,
    resources: {
      en: { translation: withOverrides(locales.base, { ...locales.overrides[provider] }) },
    },
    interpolation: { escapeValue: false, defaultVariables: locales.words[provider] },
    returnNull: false,
  })
  instances.set(provider, instance)

  return instance
}
