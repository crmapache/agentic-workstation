import type { FileOpsEffect } from '@shared/file-ops'

import { editorDocuments } from '../../state/editor-documents'
import { NO_TABS, tabsUnder, tabTarget } from '../../state/editor-tabs.utils'
import { useSelectionStore } from '../../state/selection.store'
import { TREE_ROWS } from './file-tree.constants'
import { useFileTreeStore } from './file-tree.store'
import { rowsOf, pathOfRow, survivorOf } from './file-tree.utils'
import { useTreeSelectionStore } from './tree-selection.store'

/**
 * Окно следом за действием над файлами (и его отменой): вкладки, раскрытые папки, вырезанное и
 * выделение дерева - на новых местах, вкладки убранного закрыты, появившееся показано и
 * выделено, фокус - на нём, как в Finder после вставки; убрали - фокус на соседней строке. Вкладки убранного закрываются без вопроса
 * о несохранённом: файла больше нет, а дописать его значило бы вернуть его из корзины.
 */
export const applyEffect = (projectId: string, effect: FileOpsEffect): void => {
  const tabs = useSelectionStore.getState()
  const tree = useFileTreeStore.getState()
  const picked = useTreeSelectionStore.getState()

  for (const { from, to } of effect.moved) {
    tabs.moveTabs(projectId, from, to)
    tree.moved(projectId, from, to)
    picked.moved(projectId, from, to)
  }

  for (const path of effect.removed) {
    const keys = tabsUnder(useSelectionStore.getState().tabsByProject[projectId] ?? NO_TABS, path)

    editorDocuments()?.discard(
      projectId,
      keys.map((key) => tabTarget(key).path),
    )
    tabs.closeTabs(projectId, keys)
    tree.removed(projectId, path)
    picked.removed(projectId, path)
  }

  const shown = [...effect.moved.map(({ to }) => to), ...effect.added]

  if (shown.length === 0) {
    const rows = rowsOf(document.querySelector(`[${TREE_ROWS}]`)).map(pathOfRow)
    const survivor = survivorOf(rows, effect.removed)

    if (survivor !== null) picked.select(projectId, [survivor], { focus: true })

    return
  }

  for (const path of shown) tree.revealPath(projectId, path)

  picked.select(projectId, shown, { focus: true })
}
