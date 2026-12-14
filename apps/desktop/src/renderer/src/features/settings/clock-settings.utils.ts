import type { TFunction } from 'i18next'

import { CLOCK_FORMATS, minutesClockText } from '@shared/clock'

import type { ChoiceOption } from '@agentic-workstation/ui/ChoiceField.types'

/** Час-образец у каждого формата в меню: «2:05 PM» и «14:05» - выбирают по виду, а не по слову. */
const SAMPLE_MINUTES = 14 * 60 + 5

/** Форматы часов для строки Appearance: «12-hour · 2:05 PM», «24-hour · 14:05». */
export const clockChoices = (t: TFunction): ChoiceOption[] =>
  CLOCK_FORMATS.map((format) => ({
    value: format,
    label: t(`settings.clock.${format}`),
    description: minutesClockText(SAMPLE_MINUTES, format),
  }))
