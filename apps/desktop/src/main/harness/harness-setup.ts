import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { isAvailableIn } from '@shared/connector-availability'
import type { Connector } from '@shared/connectors'

import { broadcast } from '../ipc/broadcast'
import { loginShellEnv } from '../process/shell-env'
import type { HarnessDesk } from '../project-harness/harness-desk'
import type { AskProvider } from '../providers/ask-provider'
import { listProjectFiles } from '../search/project-files'
import type { ServiceAiService } from '../service-ai/service-ai-service'
import { JsonFile } from '../storage/json-file'
import { claudeHome } from '../claude/history/transcript-paths'
import type { HarnessSettings } from './harness-service'
import { languageOf, HarnessService } from './harness-service'
import { PROJECT_FILES_TTL_MS } from './harness.constants'
import { CardCache } from './cards/card-cache'
import type { ScanContext, IdeConnector } from './scan/found-item'
import { HARNESS_SOURCES } from './sources/harness-sources'

export type HarnessSetup = {
  dataDir: string
  ask: AskProvider
  serviceAi: ServiceAiService
  /** Коннекторы IDE: уровень IDE у всех провайдеров. */
  connectors: () => readonly Connector[]
  desk: HarnessDesk
}

/** Коннектор, видимый в проекте, словами скана: имя сервера, что это и включённые инструменты. */
const ideConnectorsOf = (
  connectors: readonly Connector[],
  projectPath: string | null,
): IdeConnector[] =>
  projectPath === null
    ? []
    : connectors
        .filter((one) => one.enabled && isAvailableIn(one.availability, projectPath))
        .map((one) => ({
          serverName: one.serverName,
          kind: one.name ?? one.kind,
          description: one.description,
          instructions: one.inProjects[projectPath]?.instructions ?? '',
          tools: one.tools.filter((tool) => tool.enabled).map((tool) => tool.name),
        }))

/**
 * Файлы проекта для вложенных инструкций и масок правил: список git или обход папки. Живёт
 * минуту - слежение сканирует часто, а список большого репозитория не бесплатен.
 */
const projectFilesOf = () => {
  const known = new Map<string, { at: number; paths: readonly string[] }>()

  return async (projectPath: string): Promise<readonly string[]> => {
    const hit = known.get(projectPath)

    if (hit && Date.now() - hit.at < PROJECT_FILES_TTL_MS) return hit.paths

    const listed = await listProjectFiles(projectPath).catch(() => ({ paths: [] }))

    known.set(projectPath, { at: Date.now(), paths: listed.paths })

    return listed.paths
  }
}

/** Служба харнесса (ADR 0185): кэш карточек и язык - в своей папке userData. */
export const startHarness = async (setup: HarnessSetup): Promise<HarnessService> => {
  const folder = join(setup.dataDir, 'harness')
  const settings = new JsonFile<HarnessSettings>(join(folder, 'settings.json'))
  const askFolder = join(folder, 'ask')
  const files = projectFilesOf()

  await mkdir(askFolder, { recursive: true }).catch(() => undefined)

  const context = async (projectPath: string | null): Promise<ScanContext> => {
    const env = await loginShellEnv()
    const home = env['HOME'] || homedir()

    return {
      home,
      claudeHome: await claudeHome(),
      codexHome: env['CODEX_HOME'] || join(home, '.codex'),
      dataDir: setup.dataDir,
      projectPath,
      connectors: ideConnectorsOf(setup.connectors(), projectPath),
      only: projectPath === null ? null : await setup.desk.scanned(projectPath),
      projectFiles: () => (projectPath ? files(projectPath) : Promise.resolve([])),
    }
  }

  return new HarnessService({
    sources: HARNESS_SOURCES,
    cards: await CardCache.open(join(folder, 'cards.json')),
    settings,
    language: languageOf(await settings.read()),
    context,
    desk: setup.desk,
    onChanged: () => broadcast('harness:projectOnlyChanged', null),
    // Пустая своя папка вопроса: без хуков и CLAUDE.md чужого проекта.
    sync: { ask: setup.ask, choice: () => setup.serviceAi.value, cwd: askFolder },
    publish: (state) => broadcast('harness:changed', state),
  })
}
