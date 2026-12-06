import type { DraftChip, DraftToken } from '@shared/message-draft'

/**
 * Чип «продолжить» в поле разговора, оборванного уходом IDE (ADR 0165): само слово чипом с
 * крестиком. Живёт только в поле - отправка, история ↑ и буфер обмена получают его словом,
 * как будто человек набрал его сам: так он одинаков в ленте сразу и после перезапуска, когда
 * сообщение читается из журнала провайдера текстом.
 */

const isContinue = (token: DraftToken): boolean =>
  token.kind === 'chip' && token.chip.kind === 'continue'

/** Чип со словом на языке человека. */
export const continueChip = (word: string): DraftChip => ({ kind: 'continue', value: word })

/** Есть ли в поле чип «продолжить». */
export const holdsContinueChip = (tokens: readonly DraftToken[]): boolean => tokens.some(isContinue)

/**
 * Чип - в начало поля с пробелом за ним: набранное до ухода IDE остаётся за ним, а каретка,
 * которая встаёт в конец, дописывает сообщение после слова.
 */
export const withContinueChip = (tokens: readonly DraftToken[], word: string): DraftToken[] => {
  const [first] = tokens
  const spaced = first?.kind === 'text' && /^\s/.test(first.value)

  return [
    { kind: 'chip', chip: continueChip(word) },
    ...(spaced ? [] : [{ kind: 'text', value: ' ' } as const]),
    ...tokens,
  ]
}

/** Чип прочь вместе с пробелом, который встал за ним; набранное вокруг остаётся. */
export const withoutContinueChip = (tokens: readonly DraftToken[]): DraftToken[] => {
  const kept: DraftToken[] = []
  let afterChip = false

  for (const token of tokens) {
    if (isContinue(token)) {
      afterChip = true
      continue
    }

    if (afterChip && token.kind === 'text') {
      const value = token.value.replace(/^ /, '')

      if (value) kept.push({ kind: 'text', value })
    } else {
      kept.push(token)
    }

    afterChip = false
  }

  return kept
}

/** Чип «продолжить» - словом: так поле отдаёт его наружу. Место каждого куска сохраняется. */
export const spelledTokens = (tokens: readonly DraftToken[]): DraftToken[] =>
  tokens.map((token) =>
    token.kind === 'chip' && token.chip.kind === 'continue'
      ? { kind: 'text', value: token.chip.value }
      : token,
  )
