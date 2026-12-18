import type { TrackerAuthor, TrackerComment } from '@shared/tracker-comments'
import { isPictureFile } from '@shared/tracker-comments'

import type {
  TrackerCardWire,
  TrackerCommentWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, cutText, fitValue, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Лог карточки трекера телефону (ADR 0236): последние комментарии, текст разметкой, файлы именами
 * и миниатюрами картинок. Ответ - один кадр релея, а урезанная миниатюра - битая картинка, поэтому
 * сначала в кадр встаёт текст, а миниатюры - потом, свежие первыми и только целиком. Открытые
 * пункты (ADR 0237) - то, что по задаче ещё ждёт, - уходят из лога последними: старые записи
 * уступают им место, сколько бы лет пункту ни было.
 */

/** Сколько последних комментариев уходит телефону: лог читают с конца, старое - в IDE. */
export const COMMENTS_ON_PHONE = 50

/**
 * Длиннее этого текст комментария телефону урезается с пометкой: лог - записи о ходе работы, и
 * один длинный не должен вытеснить из кадра соседей и описание карточки.
 */
export const COMMENT_TEXT_ON_PHONE = 4 * 1024

/** Сколько кадра под миниатюры: около пяти картинок по ~25 КБ, остальное - тексту. */
export const THUMBNAILS_BUDGET = Math.floor(READ_BUDGET / 2)

/** Автор проводом: 'person' или провайдер, и откуда агент - названием (ADR 0237). */
const authorWire = (author: TrackerAuthor): { author: string; via: string | null } =>
  author.kind === 'person'
    ? { author: 'person', via: null }
    : { author: author.provider, via: author.via?.title ?? null }

/** Комментарий проводом без миниатюр: их добавляет withThumbnails, когда текст уже в кадре. */
const commentWire = (comment: TrackerComment): TrackerCommentWire => ({
  id: comment.id,
  ...authorWire(comment.author),
  createdAt: comment.createdAt,
  editedAt: comment.editedAt,
  text: cutText(comment.text, COMMENT_TEXT_ON_PHONE),
  files: comment.files.map((file) => ({
    id: file.id,
    name: file.name,
    size: file.size,
    picture: isPictureFile(file),
    thumbnail: null,
  })),
  status: comment.status,
  due: comment.due ? { ...comment.due } : null,
  resolution: comment.resolution
    ? {
        ...authorWire(comment.resolution.by),
        at: comment.resolution.at,
        text: cutText(comment.resolution.text, COMMENT_TEXT_ON_PHONE),
      }
    : null,
})

const isOpen = (comment: Pick<TrackerCommentWire, 'status'>): boolean => comment.status === 'open'

/** Номера комментариев лога, подходящих под условие, по времени - старые первыми. */
const indicesOf = <T>(list: readonly T[], test: (item: T) => boolean): number[] =>
  list.flatMap((item, index) => (test(item) ? [index] : []))

/**
 * Лог карточки по времени: открытые пункты все, остальные - последние, сколько их встаёт до
 * COMMENTS_ON_PHONE; сколько не уехало - earlierComments.
 */
export const commentLog = (
  comments: readonly TrackerComment[],
): Pick<TrackerCardWire, 'comments' | 'earlierComments'> => {
  const rest = indicesOf(comments, (comment) => comment.status !== 'open')
  const gone = new Set(rest.slice(0, Math.max(0, comments.length - COMMENTS_ON_PHONE)))
  const kept = comments.filter((_, index) => !gone.has(index))

  return { comments: kept.map(commentWire), earlierComments: gone.size }
}

/**
 * Карточка с логом в кадр, без миниатюр. Не влезла - уходят старые записи лога и решённые пункты
 * (их число - в earlierComments): описание - задача карточки, оно важнее давних записей. Не влезла
 * и без них - режутся длинные строки, а открытые пункты остаются. Только если не влезли и так,
 * уходят старые пункты: карточка без части лога лучше, чем никакой. null - не влезла вовсе.
 */
export const fitCard = (
  wire: TrackerCardWire,
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
): TrackerCardWire | null => {
  const card = redactStrings(wire, redact) as TrackerCardWire
  const comments = card.comments ?? []
  const earlier = card.earlierComments ?? 0

  if (sizeOf(card) <= budget) return card

  const gone = new Set<number>()
  const without = (): TrackerCardWire => ({
    ...card,
    comments: comments.filter((_, index) => !gone.has(index)),
    earlierComments: earlier + gone.size,
  })
  // Оценка сверху: вес без комментариев - с самым длинным числом старших, вес каждого - с запятой.
  const sizes = comments.map((comment) => sizeOf(comment) + 1)
  let used =
    sizeOf({ ...card, comments: [], earlierComments: earlier + comments.length }) +
    sizes.reduce((sum, size) => sum + size, 0)
  const drop = (order: readonly number[]) => {
    for (const index of order) {
      if (used <= budget) return

      gone.add(index)
      used -= sizes[index] ?? 0
    }
  }

  drop(indicesOf(comments, (comment) => !isOpen(comment)))

  const kept = fitValue(without(), budget)

  if (kept) return kept

  drop(indicesOf(comments, isOpen))

  return fitValue(without(), budget)
}

/**
 * Миниатюры картинок в карточку, уже вставшую в кадр: свежие комментарии первыми, пока картинки
 * занимают не больше pictures, а вся карточка - не больше budget. Первая не влезшая кончает
 * набор: старые картинки на месте свежих читались бы странно. Не влезшая и та, чьих байтов здесь
 * нет, остаются null - телефон покажет их плашкой. Data URL - знаки ASCII, в JSON не
 * экранируются: длина строки и есть её вес.
 */
export const withThumbnails = async (
  card: TrackerCardWire,
  thumbnail: (fileId: string) => Promise<string | null>,
  budget: number = READ_BUDGET,
  pictures: number = THUMBNAILS_BUDGET,
): Promise<TrackerCardWire> => {
  const comments = card.comments ?? []
  const files = comments.toReversed().flatMap((comment) => comment.files)
  const shown = new Map<string, string>()
  let room = Math.min(pictures, budget - sizeOf(card))

  for (const file of files) {
    if (!file.picture) continue

    const url = await thumbnail(file.id)

    if (!url) continue
    if (url.length > room) break

    shown.set(file.id, url)
    room -= url.length
  }

  if (shown.size === 0) return card

  return {
    ...card,
    comments: comments.map((comment) => ({
      ...comment,
      files: comment.files.map((file) => ({ ...file, thumbnail: shown.get(file.id) ?? null })),
    })),
  }
}
