import { aliasOwners, sameAliases, sortAliases, builtInAliasesOf } from '@shared/connector-aliases'
import type { ConnectorsState, ConnectorInProject } from '@shared/connectors'

import { withInProject } from './connector-in-project'
import type { ConnectorRegistry } from './connector-registry'
import { GUARDED_KINDS } from './outbound-gate'

/** Что словам человека нужно от сервиса коннекторов: реестр и весть «сервер поменялся». */
export type WordsHost = {
  registry: ConnectorRegistry
  state: () => ConnectorsState
  changedServer: (id: string) => ConnectorsState
}

/**
 * Что человек говорит модели о коннекторе: описание, свои алиасы (ADR 0152) и инструкции по
 * проектам (ADR 0053). Модель читает всё это в пояснении сервера при подключении, поэтому живые
 * разговоры переподключают сервер - как при смене инструментов. Ничего не поменялось - сервер не
 * трогается: каждое переподключение - пауза у живых разговоров.
 */
export class ConnectorWords {
  constructor(private readonly host: WordsHost) {}

  async setDescription(id: string, description: string): Promise<ConnectorsState> {
    const connector = this.host.registry.find(id)

    if (!connector || connector.description === description) return this.host.state()

    await this.host.registry.update(id, { description })

    return this.host.changedServer(id)
  }

  /**
   * Свои алиасы. Имя, которое уже есть у другого коннектора (его своё или зашитое), не
   * записывается: одно имя - один коннектор, иначе модель не поймёт, о каком речь.
   */
  async setAliases(id: string, aliases: readonly string[]): Promise<ConnectorsState> {
    const { registry } = this.host
    const connector = registry.find(id)

    if (!connector) return this.host.state()

    const owners = aliasOwners(registry.connectors, id)
    const { kept } = sortAliases(aliases, builtInAliasesOf(connector.kind), owners)

    if (sameAliases(kept, connector.aliases)) return this.host.state()

    await registry.update(id, { aliases: kept })

    return this.host.changedServer(id)
  }

  /**
   * Замок проекта закрыли или сняли (ADR 0302): у коннекторов, которые прикладывают файлы, другие
   * инструменты и пояснение.
   */
  filesGuarded(): void {
    for (const { id, kind } of this.host.registry.connectors) {
      if (GUARDED_KINDS.has(kind)) this.host.changedServer(id)
    }
  }

  /** Инструкции и профиль Chrome коннектора в проекте. Пустые - запись стирается. */
  async setInProject(
    id: string,
    projectPath: string,
    settings: ConnectorInProject,
  ): Promise<ConnectorsState> {
    const connector = this.host.registry.find(id)
    const inProjects = connector && withInProject(connector.inProjects, projectPath, settings)

    if (!inProjects) return this.host.state()

    await this.host.registry.update(id, { inProjects })

    return this.host.changedServer(id)
  }
}
