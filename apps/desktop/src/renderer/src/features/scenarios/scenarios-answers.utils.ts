import { LINK_ANSWER, LINK_SCHEME } from './scenarios.constants'

/**
 * Ответ чипом: имя вопроса и значение первой строкой. Ссылка - без протокола и www, и режет её
 * чип с начала (link): ссылки начинаются одинаково, различает их хвост.
 */
export type AnswerChip = { name: string; value: string; link: boolean }

/** Ответы, которые есть что показать, по порядку; пустые не рисуются. Длину режет место чипа. */
export const answerChips = (inputs: Readonly<Record<string, string>>): AnswerChip[] =>
  Object.entries(inputs)
    .filter(([, value]) => value.trim().length > 0)
    .map(([name, value]) => {
      const line = value.trim().split('\n')[0]?.trim() ?? ''

      return LINK_ANSWER.test(line)
        ? { name, value: line.replace(LINK_SCHEME, '').replace(/\/$/, ''), link: true }
        : { name, value: line, link: false }
    })
