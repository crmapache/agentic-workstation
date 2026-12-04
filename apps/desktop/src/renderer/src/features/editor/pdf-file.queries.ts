import type { ProjectPdfRead } from '@shared/pdf-file'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { QUERY_KEYS } from '../../state/query-keys'
import { fileRequest } from './documents.utils'

/** Документ PDF из файла, как его видит окно: unchanged до него не доходит. */
export type PdfFile = Exclude<ProjectPdfRead, { kind: 'unchanged' }>

/**
 * Документ PDF вкладки - байты файла или причина, почему их нет (ADR 0161). Вкладка сверяется
 * при каждом показе и по возврату в окно, как картинка; поменялся файл на диске - сбрасывает
 * useBinaryFileSync. Перечитывание с прежней версией (known) отвечает unchanged без байтов:
 * десятки мегабайт не едут заново, если файл тот же.
 */
export const usePdfFile = (projectId: string, path: string) => {
  const queryClient = useQueryClient()
  const queryKey = QUERY_KEYS.projectPdf(projectId, path)

  return useQuery({
    queryKey,
    queryFn: async (): Promise<PdfFile> => {
      const previous = queryClient.getQueryData<PdfFile>(queryKey)
      const known = previous?.kind === 'pdf' ? previous.version : null
      const request = fileRequest(projectId, path)
      const read = await invoke('fs:readPdf', { ...request, known })

      if (read.kind !== 'unchanged') return read
      if (previous) return previous

      return (await invoke('fs:readPdf', request)) as PdfFile
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
    // Закрытая вкладка не держит байты документа в кэше: открыть заново - прочитать с диска.
    gcTime: 0,
  })
}
