import { OWNER } from '@agentic-workstation/artifact-kit/comments/thread'
import type { IdePageData } from '@agentic-workstation/artifact-kit/page/messages'

import type { ArtifactContents } from './artifact-contents'
import type { ArtifactService } from './artifact-service'

/** День словом `2026-12-23` по часам этого компьютера: страница показывает его в шапке. */
export const dayOf = (time: number): string => {
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Всё, что странице внутри IDE нужно с первого кадра; null - её байтов здесь пока нет. */
export const pageDataOf = async (
  service: ArtifactService,
  contents: Pick<ArtifactContents, 'read'>,
  id: string,
  version: string,
): Promise<IdePageData | null> => {
  const row = service.row(id)
  const doc = row && (await contents.read(version))
  if (!row || !doc) return null

  return {
    key: id,
    doc,
    info: {
      palette: row.palette,
      day: dayOf(row.changedAt),
      ...(row.project && { project: row.project }),
    },
    threads: service.threads(id),
    me: { uid: OWNER, name: service.ownerName() },
    canComment: true,
    // Интерфейс IDE по-английски (ADR 0191), и комментарии внутри неё - тоже.
    lang: 'en',
    isCommentsOpen: false,
  }
}
