import { useQueryClient } from '@tanstack/react-query'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { isTouched } from './documents.utils'

/** Прочитанный двоичный файл: у картинки и PDF есть настоящий путь, если файл - ссылка. */
type BinaryData = { realPath?: string | null } | undefined

/** Запросы двоичных файлов проекта: картинки (просмотр Markdown, вкладка) и документы PDF. */
const BINARY_KEYS = [QUERY_KEYS.projectImages, QUERY_KEYS.projectPdfs] as const

/**
 * Изменения на диске - перечитать картинки и PDF, которых они касаются: по пути и по
 * настоящему пути (файл - ссылка внутри проекта). Человек пересохранил скриншот или отчёт -
 * просмотр и вкладка показывают новый; пачка без списка (git checkout) перечитывает видимые, и
 * прежние отвечают unchanged без байтов. Файл вне проекта приходит своим абсолютным путём,
 * пока за ним следят (outside-watch.ts). Подключается в синхронизации редактора (useEditorSync).
 */
export const useBinaryFileSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('fs:changed', ({ projectId, files }) => {
    for (const keyOf of BINARY_KEYS) {
      void queryClient.invalidateQueries({
        queryKey: keyOf(projectId),
        predicate: ({ queryKey, state }) => {
          const path = queryKey[3]
          const realPath = (state.data as BinaryData)?.realPath ?? null

          return (
            (typeof path === 'string' && isTouched(path, files)) ||
            (realPath !== null && isTouched(realPath, files))
          )
        },
      })
    }
  })
}
