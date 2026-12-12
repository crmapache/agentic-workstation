import { join } from 'node:path'

import type { FoundItem, ScanContext } from '../../scan/found-item'
import { tildeOf } from '../../scan/harness-files'
import { instructionItems } from '../../scan/instruction-items'
import { nearestGitRoot } from '../../../statistics/places/git-root'
import { placeItems, agyInstructions } from './antigravity-folder'
import { ruleItems } from './antigravity-markdown'
import type { AgyPlace } from './antigravity-places'
import { chainTo, CUSTOM_ROOTS, withRuleLimit } from './antigravity-places'
import type { PluginSwitches } from './antigravity-plugins'

const ROOTS = CUSTOM_ROOTS.map((root) => root.replace('.', '\\.')).join('|')

/** AGENTS.md и GEMINI.md вложенной папки - и в ней самой, и в её `.agents`. */
const NESTED_INSTRUCTIONS = new RegExp(`^(.+?)/(?:(?:${ROOTS})/)?(?:AGENTS|GEMINI)\\.md$`)

/** Правила вложенной папки: `<папка>/.agents/rules/*.md`. */
const NESTED_RULES = new RegExp(`^(.+?)/(${ROOTS})/rules/[^/]+\\.md$`)

/**
 * Папка внутри папки настроек (сама `.agents` проекта, плагин, скилл): её AGENTS.md - часть
 * плагина или скилла, а не инструкции вложенной папки.
 */
const insideRoot = (folder: string): boolean =>
  folder.split('/').some((part) => (CUSTOM_ROOTS as readonly string[]).includes(part))

/**
 * Вложенные папки проекта: `agy` идёт от файла, который открывает или правит, вверх до корня
 * репозитория и берёт их инструкции и правила (agy-customizations) - уровень папок.
 */
const nestedItems = async (project: string, files: readonly string[]): Promise<FoundItem[]> => {
  const rulePlaces = new Map<string, AgyPlace>()
  const instructions: Promise<FoundItem[]>[] = []

  for (const path of files) {
    const folder = NESTED_INSTRUCTIONS.exec(path)?.[1]

    if (folder && !insideRoot(folder)) {
      const file = join(project, path)

      instructions.push(
        instructionItems({
          provider: 'antigravity',
          level: 'folder',
          file,
          label: path,
          trigger: { type: 'folder', folder },
        }).then((items) => withRuleLimit(items, file)),
      )
    }

    const [, sub, root] = NESTED_RULES.exec(path) ?? []

    if (sub && root && !insideRoot(sub)) {
      rulePlaces.set(`${sub}/${root}`, {
        level: 'folder',
        dir: join(project, sub, root),
        label: `${sub}/${root}`,
        inactive: null,
        folder: sub,
      })
    }
  }

  const parts = await Promise.all([
    ...instructions,
    ...[...rulePlaces.values()].map((place) => ruleItems(place, null)),
  ])

  return parts.flat()
}

/**
 * Проект `agy`: каждая папка от проекта до корня git - её AGENTS.md и GEMINI.md и папки
 * настроек (`.agents` и старые имена), потом вложенные папки. Ближе к проекту - главнее (rank).
 */
export const projectItems = async (
  context: ScanContext,
  project: string,
  switches: PluginSwitches,
): Promise<FoundItem[]> => {
  const root = (await nearestGitRoot()(project)) ?? project
  const files = await context.projectFiles()
  const labelOf = (dir: string, path: string) =>
    dir === project ? path : tildeOf(join(dir, path), context.home)
  const parts = await Promise.all(
    chainTo(project, root).flatMap((dir) => {
      const own: AgyPlace = { level: 'project', dir, label: '', inactive: null, folder: null }

      return [
        agyInstructions(own, dir, (name) => labelOf(dir, name)),
        ...CUSTOM_ROOTS.map((name) =>
          placeItems(
            {
              level: 'project',
              dir: join(dir, name),
              label: labelOf(dir, name),
              inactive: null,
              folder: null,
            },
            {
              workflows: ['workflows'],
              projectFiles: dir === project ? files : null,
              switches,
              home: context.home,
            },
          ),
        ),
      ]
    }),
  )

  return [...parts.flat(), ...(await nestedItems(project, files))]
}
