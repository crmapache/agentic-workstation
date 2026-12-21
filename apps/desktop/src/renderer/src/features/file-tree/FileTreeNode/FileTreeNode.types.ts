import type { DirectoryEntry } from '@shared/fs'

export type FileTreeNodeProps = {
  projectId: string
  /** Чьё раскрытое и выделение: дерева проекта (его id) или избранного (favoritesTreeId). */
  treeId: string
  /** Адрес строки в этом дереве (tree-rows.utils.ts). */
  row: string
  entry: DirectoryEntry
  /** Глубина вложенности: от неё отступ строки. */
  depth: number
  /**
   * Места под стрелку нет: в корне проекта одни файлы, раскрывать нечего, и пустой столбец
   * стрелок отодвигал бы их от края панели.
   */
  flat?: boolean | undefined
  /** Первая строка корня: на ней Tab входит в дерево, пока ведущей строки нет. */
  tabStop?: boolean | undefined
  /** Папка, где лежит отмеченное, приглушённо за именем: в избранном строки из разных папок. */
  place?: string | undefined
}

export type DirectoryChildrenProps = {
  projectId: string
  treeId: string
  relativePath: string
  /** Адрес строки самой папки; у корня проекта - пустой. */
  row: string
  depth: number
}
