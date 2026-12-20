import { isAvailableIn } from '@shared/connector-availability'
import type { Connector } from '@shared/connectors'

/** Коннекторы, которыми человек открывает проект разговорам других проектов. */
const OPENING_KINDS = ['workstation', 'notifications'] as const

/**
 * Видны ли уведомления проекта разговору другого проекта (ADR 0256): по тем же правилам, что
 * карточка трекера (`workstation-scope.ts`), - пока человек не выключил в нём коннектор самой IDE.
 * Коннектор уведомлений - тоже граница: выключенный там, он закрывает и их.
 */
export const isProjectSeen = (
  connectors: readonly Pick<Connector, 'kind' | 'enabled' | 'availability'>[],
  projectPath: string,
): boolean =>
  OPENING_KINDS.every((kind) =>
    connectors.some(
      (connector) =>
        connector.kind === kind &&
        connector.enabled &&
        isAvailableIn(connector.availability, projectPath),
    ),
  )
