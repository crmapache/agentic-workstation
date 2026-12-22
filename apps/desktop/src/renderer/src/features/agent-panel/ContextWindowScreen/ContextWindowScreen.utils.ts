import type { TFunction } from 'i18next'

import type { ContextWindowProblem } from '@shared/context-window'
import { CONTEXT_WINDOW_MAX, CONTEXT_WINDOW_MIN } from '@shared/context-window'

import { WINDOW_FULL, WINDOW_COMPACT } from './ContextWindowScreen.constants'

const THOUSAND = 1_000
const MILLION = 1_000_000

/** Число токенов цифрами: «250,000». */
export const exactTokens = (tokens: number): string => tokens.toLocaleString('en-US')

/** Окно коротко и без округления: «1M», «400k», некруглое - цифрами. */
export const windowLabel = (tokens: number): string => {
  if (tokens % MILLION === 0) return `${tokens / MILLION}M`

  return tokens % THOUSAND === 0 ? `${tokens / THOUSAND}k` : exactTokens(tokens)
}

/** Своё ли это число - не «как решит Claude Code» и не готовое из списка. */
export const isCustomWindow = (tokens: number | null): tokens is number =>
  tokens !== null && tokens !== WINDOW_FULL && tokens !== WINDOW_COMPACT

/**
 * Набранное - в токены: «250000», «250,000», «250 000», «250k», «0.5M», как их пишут и в самом
 * Claude Code. Непонятное - NaN: догадка сохранила бы не то, что человек имел в виду.
 */
export const parseTokens = (typed: string): number => {
  const text = typed.trim()
  const short = /^(\d+(?:\.\d+)?)\s?([km])$/i.exec(text)

  if (short) {
    const unit = short[2]?.toLowerCase() === 'k' ? THOUSAND : MILLION

    return Math.round(Number(short[1]) * unit)
  }

  return /^\d+$|^\d{1,3}(?:[ ,]\d{3})+$/.test(text) ? Number(text.replace(/[ ,]/g, '')) : Number.NaN
}

/** Почему число не сохранилось - словами. */
export const problemText = (problem: ContextWindowProblem, t: TFunction): string =>
  t(`agentPanel.contextWindow.problems.${problem}`, {
    min: exactTokens(CONTEXT_WINDOW_MIN),
    max: exactTokens(CONTEXT_WINDOW_MAX),
  })
