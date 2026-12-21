/**
 * Атрибуты кнопки строки дерева: их ставит строка (FileTreeNode), по ним меню правой кнопки
 * и клавиши дерева (FileTreeView) узнают, над чем действие. Один источник - иначе
 * переименование одного без другого молча отключило бы меню. ROW_ADDRESS - адрес строки
 * (tree-rows.utils.ts): в дереве проекта это её путь.
 */
export const ROW_ADDRESS = 'data-tree-row'
export const ROW_DIRECTORY = 'data-tree-directory'

/** Атрибут строки «Empty folder»: адрес её папки - меню и нажатие у неё - как у папки. */
export const ROW_NOTE = 'data-tree-note'

/**
 * Атрибут контейнера строк, в нём - id дерева: по нему строка находит соседей для ⇧-щелчка, а
 * действие над файлами - какое дерево сейчас на экране.
 */
export const TREE_ROWS = 'data-tree-rows'
