import type { TFunction } from 'i18next'

import type { RunFailure } from '@shared/claude-scenario-runs'

import { failureHint } from '../scenarios-hub.utils'
import type { MomentWords } from '../scenarios-moments.utils'

/** Почему прогон не доделан - словами подсказки над плашкой; пусто - причины нет. */
export const failureWords = (t: TFunction, failure: RunFailure): string =>
  failure ? failureHint(t(`claudeCode.scenarios.failures.${failure}`, { error: '' })) : ''

/** «today 08:15» и «yesterday 23:40» таблицы - из i18n. */
export const momentWords = (t: TFunction): MomentWords => ({
  todayAt: (clock) => t('claudeCode.scenarios.todayAt', { clock }),
  yesterdayAt: (clock) => t('claudeCode.scenarios.yesterdayAt', { clock }),
})
