import type { HarnessLevel } from '@shared/harness'

import type { FoundItem } from '../../scan/found-item'
import { foundItem } from '../../scan/found-item'
import { matchesGlob } from '../../scan/globs'
import { metaFlag, metaList, metaText, tokensOf, firstLineOf } from '../../scan/harness-markdown'
import { markdownFiles } from '../../scan/markdown-files'

/** Папка Markdown одного уровня Claude Code: правила, агенты или команды. */
export type ClaudeShelf = {
  level: HarnessLevel
  dir: string
  group: string
  /** Приставка имени плагина: `frontend-design:`; у своих - пусто. */
  prefix?: string | undefined
}

/**
 * Правила (`.claude/rules`): без `paths` - в контексте всегда, с `paths` - когда Claude трогает
 * подходящие файлы. Правило проекта с масками - уровень папок (частное), у человека остаётся его
 * уровнем. Маски правила проекта, не задевшие ни одного файла, - замечание.
 */
export const ruleItems = async (
  shelf: ClaudeShelf,
  projectFiles: readonly string[] | null,
): Promise<FoundItem[]> =>
  (await markdownFiles(shelf.dir, 4)).map((rule) => {
    const globs = metaList(rule.meta, 'paths')
    const scoped = globs.length > 0
    const misses =
      scoped &&
      projectFiles !== null &&
      !projectFiles.some((path) => globs.some((glob) => matchesGlob(path, glob)))

    return foundItem({
      provider: 'claude',
      level: scoped && shelf.level === 'project' ? 'folder' : shelf.level,
      kind: 'rule',
      name: rule.stem,
      group: shelf.group,
      file: rule.file,
      realFile: rule.realFile,
      trigger: scoped ? { type: 'paths', globs } : { type: 'always' },
      rawDescription: firstLineOf(rule.body),
      startTokens: scoped ? 0 : tokensOf(rule.body),
      notes: misses ? [{ type: 'no-match' }] : [],
      content: `Rule ${rule.stem}${scoped ? ` for files ${globs.join(', ')}` : ''}\n\n${rule.body}`,
    })
  })

/**
 * Агенты (`.claude/agents`): модель зовёт их сама по описанию; одноимённые - по старшинству.
 * Файл без шапки Claude Code агентом не считает (заметка рядом, ROUTING.md) - его нет и здесь.
 */
export const agentItems = async (shelf: ClaudeShelf): Promise<FoundItem[]> =>
  (await markdownFiles(shelf.dir, 3))
    .filter((agent) => Object.keys(agent.meta).length > 0)
    .map((agent) => {
      const name = `${shelf.prefix ?? ''}${metaText(agent.meta, 'name') || agent.stem}`
      const description = metaText(agent.meta, 'description')

      return foundItem({
        provider: 'claude',
        level: shelf.level,
        kind: 'agent',
        name,
        group: shelf.group,
        file: agent.file,
        realFile: agent.realFile,
        trigger: { type: 'invoke', command: null, model: true },
        rawDescription: description,
        startTokens: tokensOf(`${name} ${description}`),
        notes: description ? [] : [{ type: 'no-description' }],
        content: agent.text,
        slot: `agent:${name}`,
      })
    })

/**
 * Команды (`.claude/commands`): `/имя`, подпапка - часть имени через «:». Одноимённый скилл
 * главнее команды - у неё тот же ключ, что у скилла.
 */
export const commandItems = async (shelf: ClaudeShelf): Promise<FoundItem[]> =>
  (await markdownFiles(shelf.dir, 3)).map((command) => {
    const name = `${shelf.prefix ?? ''}${command.stem.split('/').join(':')}`
    const description = metaText(command.meta, 'description') || firstLineOf(command.body)
    const model = metaFlag(command.meta, 'disable-model-invocation') !== true

    return foundItem({
      provider: 'claude',
      level: shelf.level,
      kind: 'command',
      name: `/${name}`,
      group: shelf.group,
      file: command.file,
      realFile: command.realFile,
      trigger: { type: 'invoke', command: `/${name}`, model },
      rawDescription: description,
      startTokens: model ? tokensOf(`${name} ${description}`) : 0,
      content: command.text,
      slot: `skill:${name}`,
    })
  })

/** Первые строки MEMORY.md, которые Claude Code кладёт в контекст на старте. */
const MEMORY_INDEX_LINES = 200

/**
 * Память Claude Code по проекту: MEMORY.md - оглавление, оно в контексте всегда (первые 200
 * строк); заметки рядом модель читает сама, когда нужно.
 */
export const memoryItems = async (dir: string, group: string): Promise<FoundItem[]> =>
  (await markdownFiles(dir, 1)).map((note) => {
    const isIndex = note.stem === 'MEMORY'
    const description =
      metaText(note.meta, 'description') || firstLineOf(isIndex ? note.text : note.body)

    return foundItem({
      provider: 'claude',
      level: 'project',
      kind: 'memory',
      name: isIndex ? 'MEMORY.md' : metaText(note.meta, 'name') || note.stem,
      group,
      file: note.file,
      realFile: note.realFile,
      trigger: isIndex ? { type: 'always' } : { type: 'invoke', command: null, model: true },
      rawDescription: description,
      startTokens: isIndex
        ? tokensOf(note.text.split('\n').slice(0, MEMORY_INDEX_LINES).join('\n'))
        : 0,
      content: note.text,
    })
  })
