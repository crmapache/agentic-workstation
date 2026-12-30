import type { TrackerBoard } from './tracker'

/**
 * Карточка доски, которую чат называет номером (ADR 0313): чтобы «#702» в тексте стал ссылкой, нужны
 * номер, заголовок для подсказки и лист, где она лежит. Вся доска чату ни к чему.
 */
export type NumberedCard = { number: number; id: string; title: string; listId: string }

/** Карточки доски с номерами. Архивных листов на доске нет - их карточки ссылками не становятся. */
export const numberedCardsOf = (board: TrackerBoard | null): NumberedCard[] =>
  (board?.lists ?? []).flatMap((list) =>
    list.groups.flatMap((group) =>
      group.tasks.flatMap(({ id, number, title }) =>
        number === null ? [] : [{ number, id, title, listId: list.id }],
      ),
    ),
  )
