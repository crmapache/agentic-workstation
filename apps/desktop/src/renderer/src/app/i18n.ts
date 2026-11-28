import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

import { provideLocales } from '../lib/provider-i18n'
import antigravityEn from '../locales/en.antigravity.json'
import codexEn from '../locales/en.codex.json'
import en from '../locales/en.json'
import kimiEn from '../locales/en.kimi.json'
import openCodeEn from '../locales/en.opencode.json'

/**
 * Переводы интерфейса. Пока один язык; новый - это файл в locales/ с теми же
 * ключами и строка в resources. Строки прямо в JSX запрещает линтер. Имя провайдера в
 * строках панели ({{agent}}, {{cli}}) здесь - Claude; у панелей других провайдеров свой
 * экземпляр со своим именем (lib/provider-i18n.ts) из строк ниже.
 */
void i18next.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false, defaultVariables: en.providerWords.claude },
  returnNull: false,
})

// Строки провайдера поверх общих - только там, где он говорит иначе, чем Claude.
provideLocales({
  base: en,
  words: en.providerWords,
  overrides: {
    claude: {},
    codex: codexEn,
    antigravity: antigravityEn,
    kimi: kimiEn,
    opencode: openCodeEn,
  },
})
