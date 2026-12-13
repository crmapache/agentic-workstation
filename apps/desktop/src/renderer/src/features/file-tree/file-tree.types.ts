/** Строка дерева или корень проекта (пустое место под строками): путь от корня, '' - корень. */
export type TreeItem = { path: string; isDirectory: boolean }

/**
 * Над чем действие дерева: at - строка под фокусом или под правой кнопкой (куда вставить и
 * создать, что переименовать), paths - выделенный набор без вложенного друг в друга (что
 * копировать, вырезать, дублировать, убрать). У корня набор пуст.
 */
export type TreeTarget = { at: TreeItem; paths: string[] }

/**
 * Выделение в дереве проекта, как в Finder: набор строк, ведущая (под фокусом клавиатуры,
 * Tab входит в дерево на ней) и опора диапазона ⇧-клика и ⇧-стрелок.
 */
export type TreeSelection = { paths: string[]; lead: string | null; anchor: string | null }

/** Какое действие отменяют ⌘Z и повторяют ⇧⌘Z - для подписи в углу окна; copy - брошенное мышью. */
export type TreeActionLabel =
  'create' | 'paste' | 'copy' | 'duplicate' | 'move' | 'rename' | 'trash'

/** Шаг истории отмены: ключ журнала главного процесса и что за действие. */
export type UndoStep = { token: string; label: TreeActionLabel }
