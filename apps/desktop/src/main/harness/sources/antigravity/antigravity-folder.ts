import { join } from 'node:path'

import type { HarnessTrigger } from '@shared/harness'

import type { FoundItem } from '../../scan/found-item'
import { readJson } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import { mcpItems } from '../../scan/mcp-items'
import { agyHookItems } from './antigravity-hooks'
import { agySkills, ruleItems, agentItems, workflowItems } from './antigravity-markdown'
import type { AgyPlace } from './antigravity-places'
import { withRuleLimit, INSTRUCTION_NAMES } from './antigravity-places'
import type { PluginSwitches } from './antigravity-plugins'
import { pluginItems } from './antigravity-plugins'

/** Инструкции AGENTS.md и GEMINI.md одной папки; длиннее 24 KB `agy` режет - замечание. */
export const agyInstructions = async (
  place: AgyPlace,
  dir: string,
  labelOf: (name: string) => string,
): Promise<FoundItem[]> => {
  const trigger: HarnessTrigger = place.folder
    ? { type: 'folder', folder: place.folder }
    : { type: 'always' }
  const lists = await Promise.all(
    INSTRUCTION_NAMES.map(async (name) =>
      withRuleLimit(
        await instructionItems({
          provider: 'antigravity',
          level: place.level,
          file: join(dir, name),
          label: labelOf(name),
          trigger,
          inactive: place.inactive,
        }),
        join(dir, name),
      ),
    ),
  )

  return lists.flat()
}

/** Что ещё читать в папке настроек, кроме общего: папки воркфлоу и файлы правил проекта. */
export type PlaceOptions = {
  workflows: readonly string[]
  /** Файлы проекта для замечания «маски ни к чему не подходят»; null - не проверять. */
  projectFiles: readonly string[] | null
  switches: PluginSwitches
  home: string
}

/**
 * Всё из одной папки настроек `agy` (`.agents` проекта или `config` папки gemini): инструкции,
 * правила, воркфлоу, скиллы, субагенты, хуки, серверы MCP (выключить их в `agy` нечем) и плагины.
 */
export const placeItems = async (place: AgyPlace, options: PlaceOptions): Promise<FoundItem[]> => {
  const mcpFile = join(place.dir, 'mcp_config.json')
  const parts = await Promise.all([
    agyInstructions(place, place.dir, (name) => `${place.label}/${name}`),
    ruleItems(place, options.projectFiles),
    ...options.workflows.map((folder) => workflowItems(place, folder)),
    agySkills(place.level, join(place.dir, 'skills'), `${place.label}/skills`, place.inactive),
    agentItems(place),
    agyHookItems({
      level: place.level,
      file: join(place.dir, 'hooks.json'),
      label: `${place.label}/hooks.json`,
      inactive: place.inactive,
      home: options.home,
    }),
    readJson(mcpFile).then((json) =>
      mcpItems({
        provider: 'antigravity',
        level: place.level,
        label: `${place.label}/mcp_config.json`,
        file: mcpFile,
        servers: json['mcpServers'],
        inactive: place.inactive,
      }),
    ),
    pluginItems(place, options.switches, options.home),
  ])

  return parts.flat()
}
