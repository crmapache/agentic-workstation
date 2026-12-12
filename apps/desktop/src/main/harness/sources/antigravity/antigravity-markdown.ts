import { join, dirname } from 'node:path'

import type { HarnessNote, HarnessLevel, HarnessTrigger, HarnessInactive } from '@shared/harness'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { matchesGlob } from '../../scan/globs'
import { metaList, metaText, tokensOf, firstLineOf } from '../../scan/harness-markdown'
import type { MarkdownFile } from '../../scan/markdown-files'
import { markdownFiles } from '../../scan/markdown-files'
import { skillItems } from '../../scan/skill-items'
import type { AgyPlace } from './antigravity-places'
import { RULE_BYTES_MAX } from './antigravity-places'

/** Значения `trigger` правила; другое или пусто - `agy` правило молча не берёт. */
const TRIGGERS = ['always_on', 'model_decision', 'glob', 'manual'] as const

type RuleTrigger = (typeof TRIGGERS)[number]

type RuleShape = {
  level: HarnessLevel
  trigger: HarnessTrigger
  startTokens: number
  inactive: HarnessInactive | null
}

/**
 * Что значит `trigger` правила: always_on - всегда (во вложенной папке - при работе в ней), glob -
 * по маскам, model_decision - по описанию решает модель, manual - `@имя`, а упоминаний `@` у CLI
 * нет - в IDE такое правило не позвать.
 */
const shapeOf = (
  place: AgyPlace,
  rule: MarkdownFile,
  trigger: RuleTrigger | undefined,
  globs: string[],
): RuleShape => {
  const scoped = place.level === 'project' || place.level === 'folder' ? 'folder' : place.level
  const description = metaText(rule.meta, 'description')

  switch (trigger) {
    case 'always_on':
      return place.folder
        ? {
            level: 'folder',
            trigger: { type: 'folder', folder: place.folder },
            startTokens: 0,
            inactive: null,
          }
        : {
            level: place.level,
            trigger: { type: 'always' },
            startTokens: tokensOf(rule.body),
            inactive: null,
          }
    case 'glob':
      return { level: scoped, trigger: { type: 'paths', globs }, startTokens: 0, inactive: null }
    case 'model_decision':
      return {
        level: place.level,
        trigger: { type: 'invoke', command: null, model: true },
        startTokens: tokensOf(`${rule.stem} ${description}`),
        inactive: null,
      }
    case 'manual':
      return {
        level: place.level,
        trigger: { type: 'invoke', command: `@${rule.stem}`, model: false },
        startTokens: 0,
        inactive: { reason: 'ide-unsupported' },
      }
    default:
      return {
        level: place.level,
        trigger: { type: 'invoke', command: null, model: false },
        startTokens: 0,
        inactive: { reason: 'disabled' },
      }
  }
}

/**
 * Правила `rules/*.md` (только прямые дети папки). Без годного `trigger` правило `agy` молча
 * выбрасывает - видно выключенным с замечанием; длиннее 24 KB - режет. Маски правила проекта, не
 * задевшие ни одного файла, - замечание (projectFiles только у правил самого проекта).
 */
export const ruleItems = async (
  place: AgyPlace,
  projectFiles: readonly string[] | null,
): Promise<FoundItem[]> =>
  (await markdownFiles(join(place.dir, 'rules'), 0)).map((rule) => {
    const raw = metaText(rule.meta, 'trigger')
    const trigger = TRIGGERS.find((value) => value === raw)
    const globs = [...metaList(rule.meta, 'globs'), ...metaList(rule.meta, 'glob')]
    const shape = shapeOf(place, rule, trigger, globs)
    const description = metaText(rule.meta, 'description')
    const notes: HarnessNote[] = []

    if (!trigger) notes.push({ type: 'ignored', field: 'trigger' })
    if (trigger === 'model_decision' && !description) notes.push({ type: 'no-description' })
    if (Buffer.byteLength(rule.text, 'utf8') > RULE_BYTES_MAX) {
      notes.push({ type: 'over-limit', limit: RULE_BYTES_MAX })
    }
    if (
      trigger === 'glob' &&
      projectFiles !== null &&
      !projectFiles.some((path) => globs.some((glob) => matchesGlob(path, glob)))
    ) {
      notes.push({ type: 'no-match' })
    }

    return foundItem({
      provider: 'antigravity',
      ...shape,
      kind: 'rule',
      name: rule.stem,
      group: `${place.label}/rules`,
      file: rule.file,
      realFile: rule.realFile,
      rawDescription: description || firstLineOf(rule.body),
      inactive: place.inactive ?? shape.inactive,
      notes,
      content: `Antigravity rule ${rule.stem} (trigger: ${raw || 'missing'}${
        globs.length ? `, files ${globs.join(', ')}` : ''
      })\n\n${rule.body}`,
    })
  })

/** Воркфлоу `workflows/*.md` - устаревшие, но `agy` ещё показывает их командой `/имя`. */
export const workflowItems = async (place: AgyPlace, folder = 'workflows'): Promise<FoundItem[]> =>
  (await markdownFiles(join(place.dir, folder), 0)).map((workflow) => {
    const name = metaText(workflow.meta, 'name') || workflow.stem

    return foundItem({
      provider: 'antigravity',
      level: place.level,
      kind: 'command',
      name: `/${name}`,
      group: `${place.label}/${folder}`,
      file: workflow.file,
      realFile: workflow.realFile,
      trigger: { type: 'invoke', command: `/${name}`, model: false },
      rawDescription: metaText(workflow.meta, 'description') || firstLineOf(workflow.body),
      inactive: place.inactive,
      content: `Antigravity workflow /${name} (deprecated in favour of skills)\n\n${workflow.text}`,
    })
  })

/** Субагенты: `agents/<имя>.md` или `agents/<имя>/agent.md`; модель зовёт их по описанию. */
export const agentItems = async (place: AgyPlace): Promise<FoundItem[]> =>
  (await markdownFiles(join(place.dir, 'agents'), 1))
    .filter((agent) => !agent.stem.includes('/') || agent.stem.endsWith('/agent'))
    .map((agent) => {
      const name =
        metaText(agent.meta, 'name') ||
        (agent.stem.endsWith('/agent') ? dirname(agent.stem) : agent.stem)
      const description = metaText(agent.meta, 'description')

      return foundItem({
        provider: 'antigravity',
        level: place.level,
        kind: 'agent',
        name,
        group: `${place.label}/agents`,
        file: agent.file,
        realFile: agent.realFile,
        trigger: { type: 'invoke', command: null, model: true },
        rawDescription: description,
        startTokens: tokensOf(`${name} ${description}`),
        inactive: place.inactive,
        notes: description ? [] : [{ type: 'no-description' }],
        content: agent.text,
        slot: `agent:${name}`,
      })
    })

/** Скиллы папки: модель видит имя и описание, человек зовёт `/имя`. */
export const agySkills = (
  level: HarnessLevel,
  dir: string,
  group: string,
  inactive: HarnessInactive | null,
): Promise<FoundItem[]> =>
  skillItems({
    provider: 'antigravity',
    level,
    dir,
    group,
    commandOf: (name) => `/${name}`,
    modelInvokes: () => true,
    inactive,
  })
