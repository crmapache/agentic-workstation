import type { ProjectImageRead } from '@shared/preview-images'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { QUERY_KEYS } from '../../state/query-keys'
import { fileRequest } from './documents.utils'

/** Картинка из файла, как её видит окно: unchanged до него не доходит. */
export type ImageFile = Exclude<ProjectImageRead, { kind: 'unchanged' }>

/** Как следить за картинкой: live - сверять при каждом показе и возврате в окно. */
type ImageFileOptions = { live?: boolean }

/**
 * Картинка файла - data URL или причина, почему её нет: для просмотра Markdown и вкладки
 * картинки. Читается один раз; поменялся файл на диске - сбрасывает useBinaryFileSync, и
 * перечитывание с прежней версией (known) отвечает unchanged без байтов, если файл тот же.
 * live - вкладка: она сверяется и при показе, и по возврату в окно, как документ редактора, -
 * за картинкой вне проекта, пока она не на виду, никто не следит.
 */
export const useImageFile = (projectId: string, path: string, { live }: ImageFileOptions = {}) => {
  const queryClient = useQueryClient()
  const queryKey = QUERY_KEYS.projectImage(projectId, path)

  return useQuery({
    queryKey,
    queryFn: async (): Promise<ImageFile> => {
      const previous = queryClient.getQueryData<ImageFile>(queryKey)
      const known = previous?.kind === 'image' ? previous.version : null
      const request = fileRequest(projectId, path)
      const read = await invoke('fs:readImage', { ...request, known })

      if (read.kind !== 'unchanged') return read
      if (previous) return previous

      return (await invoke('fs:readImage', request)) as ImageFile
    },
    staleTime: live ? 0 : Infinity,
    refetchOnWindowFocus: live === true,
  })
}
