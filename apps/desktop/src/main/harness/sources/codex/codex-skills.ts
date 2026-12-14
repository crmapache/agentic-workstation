import { join, dirname, resolve } from 'node:path'

import { parse } from 'yaml'

import type { HarnessLevel, HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { FoundItem } from '../../scan/found-item'
import { tildeOf, readText } from '../../scan/harness-files'
import { skillItems } from '../../scan/skill-items'
import type { CodexSetup } from './codex-config'
import {
  textOf,
  chainOf,
  tableAt,
  pathFrom,
  bundledOffOf,
  projectGateOf,
  CODEX_SYSTEM_DIR,
} from './codex-config'

/** Папка скиллов Codex одного уровня. */
export type CodexShelf = {
  level: HarnessLevel
  dir: string
  group: string
  inactive?: HarnessInactive | null | undefined
  /** Приставка имени скилла плагина: `pdf:` - так Codex и зовёт его, `/pdf:pdf`. */
  prefix?: string | undefined
}

/** Запись `[[skills.config]]`: скилл по пути к SKILL.md (или его папке) либо по имени. */
type SkillToggle = { path: string | null; name: string | null; enabled: boolean }

const togglesOf = (setup: CodexSetup): SkillToggle[] =>
  setup.layers.flatMap((layer) => {
    const list = tableAt(layer, 'skills')['config']

    return Array.isArray(list)
      ? list.filter(isRecord).flatMap((entry) => {
          const path = textOf(entry, 'path')
          const name = textOf(entry, 'name')
          const enabled = entry['enabled']

          return typeof enabled === 'boolean' && (path || name)
            ? [
                {
                  path: path ? pathFrom(setup.codexHome, path, setup.home) : null,
                  name: name || null,
                  enabled,
                },
              ]
            : []
        })
      : []
  })

/** Codex хранит путь скилла каноническим, а человек мог вписать и ссылку - сверяются оба. */
const matches = (toggle: SkillToggle, item: FoundItem, name: string): boolean => {
  if (toggle.name) return toggle.name === name

  const files = [item.file, item.realFile].filter((file): file is string => file !== null)

  return files.some((file) => toggle.path === file || toggle.path === resolve(dirname(file)))
}

/** Выключен ли скилл: последняя подходящая запись `[[skills.config]]` решает. */
const isToggledOff = (toggles: readonly SkillToggle[], item: FoundItem, name: string): boolean => {
  let enabled = true

  for (const toggle of toggles) if (matches(toggle, item, name)) enabled = toggle.enabled

  return !enabled
}

/**
 * `agents/openai.yaml` рядом со SKILL.md: `policy.allow_implicit_invocation: false` - модель сама
 * скилл не берёт и в списке его не видит, только человек командой.
 */
const implicitAllowed = async (skillFile: string): Promise<boolean> => {
  const text = await readText(join(dirname(skillFile), 'agents', 'openai.yaml'))

  if (!text) return true

  try {
    const doc: unknown = parse(text)
    const policy = isRecord(doc) ? doc['policy'] : null
    const allow = isRecord(policy) ? policy['allow_implicit_invocation'] : null

    return allow !== false && allow !== 'false'
  } catch {
    return true
  }
}

/**
 * Скиллы папки Codex: одноимённые не сливаются (Codex показывает оба), выключенные в
 * `[[skills.config]]` - «выключен», скилл без неявного вызова - без веса в контексте.
 */
export const codexSkillItems = async (
  setup: CodexSetup,
  shelf: CodexShelf,
): Promise<FoundItem[]> => {
  const toggles = togglesOf(setup)
  const prefix = shelf.prefix ?? ''
  const items = await skillItems({
    provider: 'codex',
    level: shelf.level,
    dir: shelf.dir,
    group: shelf.group,
    commandOf: (name) => `/${prefix}${name}`,
    modelInvokes: () => true,
    inactive: shelf.inactive,
  })

  return Promise.all(
    items.map(async (item) => {
      const name = `${prefix}${item.name}`
      const model = item.file ? await implicitAllowed(item.file) : true
      const off: HarnessInactive | null = isToggledOff(toggles, item, name)
        ? { reason: 'disabled' }
        : null

      return {
        ...item,
        name,
        trigger: { type: 'invoke', command: `/${name}`, model },
        startTokens: model ? item.startTokens : 0,
        inactive: item.inactive ?? off,
        slot: `skill:${name}`,
      }
    }),
  )
}

/**
 * Папки скиллов Codex, кроме плагинов: политика, встроенные, человек (старая папка в доме Codex
 * и общая `~/.agents/skills`), проект. `.codex/skills` проекта ждёт доверия, а `.agents/skills`
 * Codex читает в каждой папке от проекта до корня и без него.
 */
export const skillShelves = (setup: CodexSetup): CodexShelf[] => {
  const { home, codexHome, project } = setup
  const system = join(codexHome, 'skills', '.system')
  const userSkills = join(codexHome, 'skills')
  const projectShelves: CodexShelf[] = project
    ? [
        {
          level: 'project',
          dir: join(project.path, '.codex', 'skills'),
          group: '.codex/skills',
          inactive: projectGateOf(setup),
        },
        ...chainOf(project)
          .reverse()
          // `~/.agents/skills` - уже полка человека, второй раз её не показывать.
          .filter((dir) => dir !== home)
          .map((dir): CodexShelf => {
            const at = join(dir, '.agents', 'skills')

            return {
              level: 'project',
              dir: at,
              group: dir === project.path ? '.agents/skills' : tildeOf(at, home),
            }
          }),
      ]
    : []

  return [
    {
      level: 'policy',
      dir: join(CODEX_SYSTEM_DIR, 'skills'),
      group: join(CODEX_SYSTEM_DIR, 'skills'),
    },
    {
      level: 'builtin',
      dir: system,
      group: tildeOf(system, home),
      inactive: bundledOffOf(setup) ? { reason: 'disabled' } : null,
    },
    { level: 'user', dir: userSkills, group: tildeOf(userSkills, home) },
    { level: 'user', dir: join(home, '.agents', 'skills'), group: '~/.agents/skills' },
    ...projectShelves,
  ]
}
