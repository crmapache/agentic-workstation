import { isAvailableIn } from '@shared/connector-availability'

import { SERVICE_NAME } from '../connectors/connector-view'
import type { ConnectorsService } from '../connectors/connectors-service'
import { TaskAuthor } from '../tasks/task-author'
import type { ServiceWorkHost } from './service-work'
import { serviceAuthorAsk } from './service-work'

/**
 * Автор заданий на провайдере служебной работы (Settings → AI): разовый вопрос с ответом по
 * схеме, без инструментов, в своей пустой папке (service-work.ts). Коннекторы - включённые и
 * видимые в проекте, с именем сервиса и словами человека.
 */
export const serviceTaskAuthor = (
  host: ServiceWorkHost,
  connectors: ConnectorsService,
): TaskAuthor =>
  new TaskAuthor({
    ask: serviceAuthorAsk(host),
    connectors: (projectPath) =>
      connectors
        .getState()
        .connectors.filter(
          (connector) => connector.enabled && isAvailableIn(connector.availability, projectPath),
        )
        .map((connector) => ({
          server: connector.serverName,
          title: [
            connector.name ?? SERVICE_NAME[connector.kind],
            connector.label,
            connector.account,
          ]
            .filter(Boolean)
            .join(', '),
          description: connector.description,
        })),
    now: () => new Date(),
  })
