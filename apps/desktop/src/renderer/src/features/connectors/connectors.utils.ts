import type { ImportCandidate } from '@shared/connectors'

import { baseName } from '../../lib/path.utils'

/** Хост адреса, куда ходит коннектор: его человек должен узнать с одного взгляда. Общий у вида и окна ИИ. */
export const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** Где сервер был настроен - ключ подписи и имя проекта (последняя часть пути). */
export const importScope = (
  candidate: ImportCandidate,
): { key: ImportCandidate['scope']; project: string } => ({
  key: candidate.scope,
  project: candidate.projectPath ? baseName(candidate.projectPath) : '',
})
