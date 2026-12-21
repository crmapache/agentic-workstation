import type { FileMove } from '@shared/file-ops'
import { isRecord } from '@shared/records'

/** Отмеченные пути (от корня, через «/») каждого проекта - по его папке. */
export type FavoritesState = Record<string, string[]>

/** Файл избранного: чужое и негодное отбрасывается, а не роняет список. */
export const parseFavorites = (value: unknown): FavoritesState =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).flatMap(([root, paths]) => {
          const kept = Array.isArray(paths)
            ? [...new Set(paths.filter((path) => typeof path === 'string' && path !== ''))]
            : []

          return kept.length > 0 ? [[root, kept as string[]]] : []
        }),
      )
    : {}

/** Отметить набор или снять с него отметку; отмеченное дважды - одной записью. */
export const withFavorite = (
  current: readonly string[],
  paths: readonly string[],
  favorite: boolean,
): string[] =>
  favorite ? [...new Set([...current, ...paths])] : current.filter((path) => !paths.includes(path))

const isInside = (path: string, folder: string) => path.startsWith(`${folder}/`)

/** Папки, чьё содержимое переехало: о них надо спросить диск, остались ли они сами. */
export const foldersOfMoves = (
  favorites: readonly string[],
  moves: readonly FileMove[],
): string[] => favorites.filter((path) => moves.some(({ from }) => isInside(from, path)))

/**
 * Куда уехала папка, которой больше нет, - по её файлам: «ui/a.ts» → «kit/a.ts» и «ui/b/c.ts» →
 * «kit/b/c.ts» говорят «ui → kit». Вне IDE (git mv, агент) переносы известны только пофайлово.
 * Файлы разошлись по разным местам - туда, куда ушло большинство.
 */
const folderMovedTo = (folder: string, moves: readonly FileMove[]): string | null => {
  const votes = new Map<string, number>()

  for (const { from, to } of moves) {
    const tail = isInside(from, folder) ? from.slice(folder.length) : null
    const place = tail !== null && to.endsWith(tail) ? to.slice(0, -tail.length) : ''

    if (place) votes.set(place, (votes.get(place) ?? 0) + 1)
  }

  const [best] = [...votes].sort(([, left], [, right]) => right - left)

  return best?.[0] ?? null
}

/**
 * Избранное после переносов: сам перенесённый и всё внутри перенесённой папки - на новых местах.
 * gone - отмеченные папки, которых после переноса не стало: их новое место видно по файлам.
 */
export const movedFavorites = (
  favorites: readonly string[],
  moves: readonly FileMove[],
  gone: ReadonlySet<string>,
): string[] => {
  const placeOf = (favorite: string) =>
    (gone.has(favorite) ? folderMovedTo(favorite, moves) : null) ??
    moves.reduce(
      (path, { from, to }) =>
        path === from || isInside(path, from) ? to + path.slice(from.length) : path,
      favorite,
    )

  return [...new Set(favorites.map(placeOf))]
}
