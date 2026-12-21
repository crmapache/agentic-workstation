import type { DirectoryEntry } from './fs'

/**
 * Избранное проекта (ADR 0266): файлы и папки, отмеченные человеком. entries - то, что сейчас есть
 * на диске, в порядке дерева; missing - пути отмеченного, которого сейчас нет (другая ветка,
 * корзина): оно помнится и вернётся в список вместе с файлом.
 */
export type ProjectFavorites = { entries: DirectoryEntry[]; missing: string[] }
