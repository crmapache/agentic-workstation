import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import type { TrackerBoard, TrackerTemplate } from '@shared/tracker'

import { useTrackerActions } from '../tracker.actions'
import { useTrackerStore } from '../tracker.store'

/**
 * Листы открытого проекта: какой открыт, вкладка нового листа и имя, которое дописывают после
 * выбора шаблона. Нового листа и не начинали, а листов нет - выбор шаблона стоит на месте доски.
 */
export const useLists = (rootPath: string | null, board: TrackerBoard | undefined) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const stored = useTrackerStore((state) => (rootPath ? state.activeByPath[rootPath] : undefined))
  const setActive = useTrackerStore((state) => state.setActive)
  // Проект, в котором начали новый лист: ушёл в другой проект - там своя доска, а не чужой выбор.
  const [draftPath, setDraftPath] = useState<string | null>(null)
  const [namingId, setNamingId] = useState<string | null>(null)
  const lists = board?.lists ?? []
  const active = lists.find((one) => one.id === stored) ?? lists[0] ?? null
  const shownId = active?.id ?? null

  // Показанная вкладка запоминается сразу, а не с первого клика: иначе перенос вкладки в начало
  // ряда (или новый лист первым) молча сменил бы открытую доску.
  useEffect(() => {
    if (rootPath && shownId && stored !== shownId) setActive(rootPath, shownId)
  }, [rootPath, shownId, stored, setActive])

  const activate = (id: string) => {
    setDraftPath(null)
    if (rootPath) setActive(rootPath, id)
  }

  return {
    lists,
    active,
    namingId,
    isDrafting: rootPath !== null && board !== undefined && (draftPath === rootPath || !active),
    activate,
    draft: () => setDraftPath(rootPath),
    cancelDraft: () => setDraftPath(null),
    create: async (template: TrackerTemplate) => {
      const title = t(`tracker.newList.${template}.name`)
      const { created } = await apply({ kind: 'list.create', title, template })

      if (!created) return

      activate(created)
      setNamingId(created)
    },
    name: (id: string, title: string | null) => {
      const next = title?.trim()

      setNamingId(null)
      if (next && next !== lists.find((one) => one.id === id)?.title)
        void apply({ kind: 'list.update', id, title: next })
    },
  }
}
