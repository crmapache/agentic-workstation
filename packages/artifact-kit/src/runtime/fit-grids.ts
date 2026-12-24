import { all } from './dom.ts'
import { isTextRoomy } from './fit-words.ts'

/**
 * Карточки в столбцы: сколько их встаёт в ряд, решают слова. Пробуем от просторной раскладки к одной
 * колонке и берём первую, где слово не рвётся и текст не сжат в столбик.
 */
const byColumns =
  (texts: string, narrowest: number, tries: (most: number) => readonly number[]) =>
  (box: HTMLElement) => {
    const most = Number(box.dataset.cols) || 1
    const isRoomy = () =>
      [...box.children].every((card) => card.clientWidth >= narrowest) &&
      all(box, texts).every((node) => isTextRoomy(node, 9))
    for (const count of tries(most)) {
      box.style.setProperty('--cols', String(count))
      box.dataset.view = String(count)
      if (count === 1 || isRoomy()) return
    }
  }

/** Доска: ряд, пополам, парами, столбцом. Метка может встать в две строки - слово в ней цело. */
export const board = byColumns('.card-item p, .badge .cap, header b', 190, (most) => [
  most,
  ...[Math.ceil(most / 2), 2, 1].filter(
    (count, i, all) => count < most && all.indexOf(count) === i,
  ),
])

export const facts = byColumns('dt .cap, dd', 118, (most) => [
  most,
  ...[2, 1].filter((count) => count < most),
])
