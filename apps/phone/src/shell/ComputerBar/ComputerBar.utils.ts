import type { TFunction } from 'i18next'

import type { ComputerWire } from '@agentic-workstation/remote-protocol/desk-wire-types'

/** Чья работа на экране: провайдер, а процесс не назвался - «ИИ». */
export const computerWho = (t: TFunction, { provider }: ComputerWire): string =>
  t('computer.using', {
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
