/**
 * Атрибуты кнопки строки дерева: их ставит строка (FileTreeNode), по ним меню правой кнопки
 * и клавиши дерева (FileTreeView) узнают, над чем действие. Один источник - иначе
 * переименование одного без другого молча отключило бы меню.
 */
export const ROW_PATH = 'data-tree-path'
export const ROW_DIRECTORY = 'data-tree-directory'

/** Атрибут строки «Empty folder»: путь её папки - меню и нажатие у неё - как у папки. */
export const ROW_NOTE = 'data-tree-note'

/** Атрибут контейнера строк дерева: по нему строка находит соседей для ⇧-щелчка. */
export const TREE_ROWS = 'data-tree-rows'
