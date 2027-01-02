import type { TFunction } from 'i18next'

import type { ComputerWire } from '@agentic-workstation/remote-protocol/desk-wire-types'

/** Чья работа на экране (или кто его просит): провайдер, а процесс не назвался - «ИИ». */
export const computerWho = (t: TFunction, { state, provider }: ComputerWire): string =>
  t(state === 'asking' ? 'computer.asking' : 'computer.using', {
    who: provider
      ? t(`push.providers.${provider}`, { defaultValue: provider })
      : t('computer.someone'),
  })

/**
 * Вторая строка: проект и что ИИ делает, на паузе - «Paused». Проект пуст - работа дома IDE; нечего
 * сказать - строки нет.
 */
export const computerNote = (t: TFunction, { state, project, said }: ComputerWire): string =>
  [project, state === 'paused' ? t('computer.paused') : said].filter(Boolean).join(' · ')
