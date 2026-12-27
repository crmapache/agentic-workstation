/**
 * Сделанная запись лога карточки одной строкой (ADR 0298): первая фраза комментария без разметки. Одно
 * правило у окна и телефона: свёрнутый лог на обоих читается одинаково.
 */

/** Разметка, которой в строке не место: значки начала строки, жирный и код, ссылка - своим текстом. */
const plain = (line: string): string =>
  line
    .replace(/^\s*(?:>\s?|#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)+/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .trim()

/** Первая непустая строка словами; текста нет - пусто (комментарий из одних файлов). */
export const commentLine = (text: string): string => {
  for (const line of text.split('\n')) {
    const words = /^\s*(?:```|-{3,}\s*$|\|)/.test(line) ? '' : plain(line)

    if (words) return words
  }

  return ''
}

/** Лог по статусу: чего ещё ждут (прежние открытые пункты) и сделанное, свежие сверху у обоих. */
export const splitLog = <T extends { status?: string | null | undefined }>(
  comments: readonly T[],
): { open: T[]; done: T[] } => {
  const latest = comments.toReversed()

  return {
    open: latest.filter((one) => one.status === 'open'),
    done: latest.filter((one) => one.status !== 'open'),
  }
}
