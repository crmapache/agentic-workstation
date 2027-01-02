import { realpath } from 'node:fs/promises'
import { relative, isAbsolute } from 'node:path'

import type { CodexHookView } from '@shared/project-harness'
import { isRecord } from '@shared/records'

/** Что app-server отвечает о скиллах, хуках и инструкциях - и что из этого личное (ADR 0319). */

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : []

const text = (record: Record<string, unknown>, key: string): string => {
  const value = record[key]

  return typeof value === 'string' ? value : ''
}

const entriesOf = (reply: unknown, key: string): Record<string, unknown>[] =>
  records(isRecord(reply) ? reply['data'] : null).flatMap((entry) => records(entry[key]))

const isInside = (folder: string, path: string): boolean => {
  const way = relative(folder, path)

  return way === '' || (!way.startsWith('..') && !isAbsolute(way))
}

/** Папка и она же без ссылок: Codex называет то один путь, то другой. */
export const bothPaths = async (folder: string): Promise<string[]> => [
  ...new Set([folder, await realpath(folder).catch(() => folder)]),
]

/**
 * Файлы включённых личных скиллов (`skills/list`). Чистая папка CODEX_HOME их не отрезает все:
 * `~/.agents/skills` Codex находит по домашней папке. Корень скиллов IDE - тоже уровень человека,
 * но он свой.
 */
export const personalSkills = (reply: unknown, ideRoots: readonly string[]): string[] =>
  entriesOf(reply, 'skills')
    .filter((skill) => skill['enabled'] !== false)
    .filter((skill) => skill['scope'] === 'user' || text(skill, 'pluginId') !== '')
    .map((skill) => text(skill, 'path'))
    .filter((path) => !ideRoots.some((root) => isInside(root, path)))

/** Инструкции, которые прочёл поток, но лежащие не в проекте (`instructionSources`). */
export const foreignSources = (reply: unknown, roots: readonly string[]): string[] => {
  const sources = isRecord(reply) ? reply['instructionSources'] : null

  return Array.isArray(sources)
    ? sources
        .filter((path): path is string => typeof path === 'string')
        .filter((path) => !roots.some((root) => isInside(root, path)))
    : []
}

/** Включённые хуки проекта в ответе `hooks/list`; личных в чистом профиле нет. */
const ofProject = (reply: unknown): Record<string, unknown>[] =>
  entriesOf(reply, 'hooks').filter(
    (hook) => hook['source'] === 'project' && hook['enabled'] !== false,
  )

/** Хуки проекта - виду Harness. */
export const projectHooks = (reply: unknown): CodexHookView[] =>
  ofProject(reply)
    .map((hook) => ({
      key: text(hook, 'key'),
      event: text(hook, 'eventName'),
      matcher: text(hook, 'matcher'),
      command: text(hook, 'command') || text(hook, 'tool') || text(hook, 'handlerType'),
    }))
    .filter((hook) => hook.key !== '')

/** Хуки проекта, которые Codex не запустит, пока им не доверяют: ключ → отпечаток нынешнего вида. */
export const untrustedHooks = (reply: unknown): Map<string, string> =>
  new Map(
    ofProject(reply)
      .filter((hook) => hook['trustStatus'] === 'untrusted' || hook['trustStatus'] === 'modified')
      .map((hook) => [text(hook, 'key'), text(hook, 'currentHash')]),
  )

/** Хуки человека: в чистом профиле их не бывает, и если есть - запускать нельзя. */
export const personalHooks = (reply: unknown): string[] =>
  entriesOf(reply, 'hooks')
    .filter((hook) => hook['source'] === 'user' || hook['source'] === 'plugin')
    .map((hook) => text(hook, 'sourcePath'))
