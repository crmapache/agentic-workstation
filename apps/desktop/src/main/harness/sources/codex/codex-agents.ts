import { join, dirname, basename } from 'node:path'

import type { HarnessNote, HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { realOf, filesIn, readText } from '../../scan/harness-files'
import { tokensOf } from '../../scan/harness-markdown'
import type { Toml } from './codex-config'
import { textOf, tomlOf, tableAt, pathFrom } from './codex-config'

/** Папка агентов Codex (`agents/*.toml`) одного уровня. */
export type AgentShelf = {
  level: HarnessLevel
  dir: string
  group: string
  inactive: HarnessInactive | null
}

/**
 * Поля файла роли, без которых Codex роль пропускает («agent role file must define…»): модель
 * такого агента не получит, хотя файл на месте.
 */
const REQUIRED = ['name', 'description', 'developer_instructions'] as const

const agentItem = ({
  description,
  ...fields
}: {
  level: HarnessLevel
  name: string
  description: string
  group: string
  file: string
  realFile: string
  inactive: HarnessInactive | null
  notes: HarnessNote[]
  content: string
}): FoundItem =>
  foundItem({
    provider: 'codex',
    kind: 'agent',
    trigger: { type: 'invoke', command: null, model: true },
    rawDescription: description,
    startTokens: tokensOf(`${fields.name} ${description}`),
    slot: `agent:${fields.name}`,
    ...fields,
  })

const fileAgent = async (shelf: AgentShelf, relative: string): Promise<FoundItem | null> => {
  const file = join(shelf.dir, relative)
  const text = await readText(file)

  if (text === null) return null

  const toml = tomlOf(text)

  return agentItem({
    level: shelf.level,
    name: textOf(toml, 'name') || basename(relative, '.toml'),
    description: textOf(toml, 'description'),
    group: shelf.group,
    file,
    realFile: await realOf(file),
    inactive: shelf.inactive,
    notes: REQUIRED.filter((key) => !textOf(toml, key)).map((field): HarnessNote => ({
      type: 'ignored',
      field,
    })),
    content: text,
  })
}

/** Агенты-файлы: роль на файл, модель зовёт их сама по описанию. */
export const agentFileItems = async (shelf: AgentShelf): Promise<FoundItem[]> => {
  const files = await filesIn(shelf.dir, '.toml', 0)
  const items = await Promise.all(files.map((relative) => fileAgent(shelf, relative)))

  return items.filter((item): item is FoundItem => item !== null)
}

/** Где записаны роли `[agents.<имя>]`: файл настроек, его уровень и подпись. */
export type AgentTable = {
  level: HarnessLevel
  config: Toml
  file: string
  label: string
  home: string
  inactive: HarnessInactive | null
}

const tableAgent = async (source: AgentTable, name: string, role: Toml): Promise<FoundItem> => {
  const reference = textOf(role, 'config_file')
  const roleFile = reference ? pathFrom(dirname(source.file), reference, source.home) : null
  const roleText = roleFile ? await readText(roleFile) : null
  const description = textOf(role, 'description') || textOf(tomlOf(roleText ?? ''), 'description')
  const notes: HarnessNote[] = description ? [] : [{ type: 'ignored', field: 'description' }]

  if (roleFile && roleText === null) notes.push({ type: 'missing-file', path: roleFile })

  const file = roleFile && roleText !== null ? roleFile : source.file

  return agentItem({
    level: source.level,
    name,
    description,
    group: source.label,
    file,
    realFile: await realOf(file),
    inactive: source.inactive,
    notes,
    content: [
      `Codex agent role [agents.${name}] in ${source.label}`,
      JSON.stringify(role, null, 2),
      roleText === null ? '' : `Role file ${roleFile ?? ''}:\n${roleText}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
  })
}

/**
 * Роли в `[agents.<имя>]` файла настроек: описание и, по желанию, свой файл роли. Числа рядом
 * (`[agents] max_threads`) - настройки, а не роли.
 */
export const agentTableItems = (source: AgentTable): Promise<FoundItem[]> =>
  Promise.all(
    Object.entries(tableAt(source.config, 'agents')).flatMap(([name, role]) =>
      isRecord(role) ? [tableAgent(source, name, role)] : [],
    ),
  )
