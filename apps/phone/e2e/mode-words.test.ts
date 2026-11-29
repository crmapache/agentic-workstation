import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import i18next from 'i18next'
import { it, expect, describe } from 'vitest'

import { capabilitiesOf } from '@shared/panel-capabilities'
import { PROVIDER_IDS } from '@shared/providers'

import { modeWord } from '../src/lib/options.utils'
import en from '../src/locales/en.json'

/**
 * Слова режимов телефона - те же, что в меню MODE панели этого провайдера в окне IDE (ADR 0076):
 * один и тот же режим у провайдеров зовётся по-разному, и телефон со словами Claude показывал у
 * Kimi «Bypass permissions» там, где окно пишет «Never Ask», а «Auto» - там, где окно пишет
 * «Ask When Needed».
 * Слова окна - его переводы: общие и поверх них свои у провайдера (lib/provider-i18n.ts окна).
 */

type Words = Record<string, Record<string, string>>

const LOCALES = join(import.meta.dirname, '../../desktop/src/renderer/src/locales')

const read = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(LOCALES, file), 'utf8')) as Record<string, unknown>

const modesOf = (locale: Record<string, unknown>): Partial<Words> => {
  const panel = locale['agentPanel'] as { modes?: Words } | undefined

  return panel?.modes ?? {}
}

const desktop = read('en.json')
const general = modesOf(desktop)
const providerWords = desktop['providerWords'] as Record<string, Record<string, string>>

/** Слово окна: своё у провайдера, иначе общее, с его именем вместо {{agent}} и {{cli}}. */
const windowWord = (provider: string, group: string, mode: string): string => {
  const own = provider === 'claude' ? {} : modesOf(read(`en.${provider}.json`))
  const word = own[group]?.[mode] ?? general[group]?.[mode] ?? ''

  return word.replace(/\{\{(agent|cli)\}\}/g, (_match, name: string) => {
    return providerWords[provider]?.[name] ?? ''
  })
}

const phone = i18next.createInstance()

void phone.init({ lng: 'en', initAsync: false, resources: { en: { translation: en } } })

describe('режимы на телефоне - словами окна IDE', () => {
  for (const provider of PROVIDER_IDS) {
    it(`${provider}: подпись, коротко и пояснение каждого режима`, () => {
      for (const mode of capabilitiesOf(provider).modes) {
        const shown = {
          label: modeWord(phone.t, provider, mode, 'label'),
          short: modeWord(phone.t, provider, mode, 'short'),
          description: modeWord(phone.t, provider, mode, 'description'),
        }

        expect(shown, mode).toEqual({
          label: windowWord(provider, 'labels', mode),
          short: windowWord(provider, 'short', mode),
          description: windowWord(provider, 'hints', mode),
        })
      }
    })
  }
})
