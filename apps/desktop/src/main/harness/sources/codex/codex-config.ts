import { stat } from 'node:fs/promises'
import { sep, join, dirname, resolve, isAbsolute } from 'node:path'

import { parse } from 'smol-toml'

import type { HarnessInactive } from '@shared/harness'
import { isRecord } from '@shared/records'

import type { ScanContext } from '../../scan/found-item'
import { readText } from '../../scan/harness-files'

/** Папка политики организации у Codex: её хуки и скиллы главнее личных и не спрашивают доверия. */
export const CODEX_SYSTEM_DIR = '/etc/codex'

/** project_doc_max_bytes по умолчанию: столько байт проектных AGENTS.md Codex берёт в контекст. */
const DOC_MAX_BYTES = 32 * 1024

/** Маркеры корня проекта по умолчанию (project_root_markers). */
const ROOT_MARKERS = ['.git']

export type Toml = Record<string, unknown>

/** Текст TOML объектом; битый - пусто: чужой файл скан не роняет. */
export const tomlOf = (text: string): Toml => {
  try {
    const value: unknown = parse(text)

    return isRecord(value) ? value : {}
  } catch {
    return {}
  }
}

export const readToml = async (file: string): Promise<Toml> => {
  const text = await readText(file)

  return text === null ? {} : tomlOf(text)
}

/** Вложенная таблица по ключам; нет или не таблица - пустая. */
export const tableAt = (toml: Toml, ...keys: readonly string[]): Toml => {
  let at: unknown = toml

  for (const key of keys) at = isRecord(at) ? at[key] : undefined

  return isRecord(at) ? at : {}
}

/** Строковое поле без пробелов по краям; не строка - пусто. */
export const textOf = (toml: Toml, key: string): string => {
  const value = toml[key]

  return typeof value === 'string' ? value.trim() : ''
}

const textsOf = (value: unknown): string[] | null =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : null

const flagOf = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

/** Проект глазами Codex: его настройки, доверие и корень, от которого он читает инструкции. */
export type CodexProject = {
  path: string
  /** `.codex/config.toml` проекта: читается всегда, чтобы показать, а действует только при доверии. */
  config: Toml
  trusted: boolean
  /** Ближайшая папка вверх с маркером корня (.git); нет - null, и Codex смотрит только сам проект. */
  root: string | null
}

/** Что нужно всем частям скана Codex: дома, настройки человека и проекта, доверие. */
export type CodexSetup = {
  home: string
  codexHome: string
  /** `config.toml` человека: доверие проектам, состояние хуков и плагины живут только здесь. */
  user: Toml
  /** Действующие слои настроек: человек, поверх - проект, если ему доверяют. */
  layers: Toml[]
  project: CodexProject | null
  /** Проект «только проектный харнес» (ADR 0319): слоя человека нет, его хуки одобряют в IDE. */
  only: ScanContext['only']
}

/** Значение настройки по слоям: проект поверх человека; нигде не задано - null. */
export const settingOf = <T>(setup: CodexSetup, read: (toml: Toml) => T | null): T | null => {
  let found: T | null = null

  for (const layer of setup.layers) found = read(layer) ?? found

  return found
}

/** Запасные имена инструкций папки после AGENTS.override.md и AGENTS.md. */
export const fallbackNamesOf = (setup: CodexSetup): string[] =>
  settingOf(setup, (toml) => textsOf(toml['project_doc_fallback_filenames'])) ?? []

export const docMaxBytesOf = (setup: CodexSetup): number =>
  settingOf(setup, (toml) => {
    const value = toml['project_doc_max_bytes']

    return typeof value === 'number' ? value : null
  }) ?? DOC_MAX_BYTES

/** `[features] hooks = false` - хуки Codex не запускает вовсе, в каком бы файле они ни лежали. */
export const hooksOffOf = (setup: CodexSetup): boolean =>
  settingOf(setup, (toml) => flagOf(tableAt(toml, 'features')['hooks'])) === false

/** `[skills.bundled] enabled = false` - встроенные скиллы (`skills/.system`) выключены. */
export const bundledOffOf = (setup: CodexSetup): boolean =>
  settingOf(setup, (toml) => flagOf(tableAt(toml, 'skills', 'bundled')['enabled'])) === false

/** Что ставить элементам `.codex/` проекта: папку без доверия Codex не читает вовсе. */
export const projectGateOf = (setup: CodexSetup): HarnessInactive | null =>
  setup.project?.trusted ? null : { reason: 'untrusted' }

/** Путь из настроек: `~/` - от домашней папки, относительный - от папки файла настроек. */
export const pathFrom = (base: string, path: string, home: string): string =>
  path.startsWith('~/') ? join(home, path.slice(2)) : resolve(base, path)

/** Папки от корня проекта до самого проекта, сверху вниз; корня нет - один проект. */
export const chainOf = (project: CodexProject): string[] => {
  const dirs: string[] = []

  for (let dir = project.path; ; dir = dirname(dir)) {
    dirs.unshift(dir)

    if (!project.root || dir === project.root || dirname(dir) === dir) return dirs
  }
}

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  )

/** Ближайшая папка вверх от `from` (включая её) с любым из маркеров; нет - null. */
const rootOf = async (from: string, markers: readonly string[]): Promise<string | null> => {
  if (markers.length === 0) return null

  for (let dir = from; ; dir = dirname(dir)) {
    const hits = await Promise.all(markers.map((marker) => exists(join(dir, marker))))

    if (hits.some(Boolean)) return dir
    if (dirname(dir) === dir) return null
  }
}

/**
 * Основной репозиторий для worktree: у него `.git` - файл со ссылкой в `<repo>/.git/worktrees/<имя>`.
 * Codex наследует доверие worktree от основного проекта - иначе каждый worktree сценария IDE
 * был бы для него чужим.
 */
const mainRepoOf = async (gitRoot: string): Promise<string> => {
  const link = /^gitdir:\s*(.+)$/m.exec((await readText(join(gitRoot, '.git'))) ?? '')?.[1]?.trim()

  if (!link) return gitRoot

  const gitDir = isAbsolute(link) ? link : resolve(gitRoot, link)
  const at = gitDir.lastIndexOf(`${sep}.git${sep}worktrees${sep}`)

  return at > 0 ? gitDir.slice(0, at) : gitRoot
}

const trustLevelOf = (projects: Toml, path: string): string | null => {
  const entry = projects[path]

  return isRecord(entry) && typeof entry['trust_level'] === 'string' ? entry['trust_level'] : null
}

/** Доверие Codex: запись самого проекта, нет её - запись корня git (у worktree - основного). */
const isTrusted = async (user: Toml, path: string): Promise<boolean> => {
  const projects = tableAt(user, 'projects')
  const own = trustLevelOf(projects, path)

  if (own) return own === 'trusted'

  const gitRoot = await rootOf(path, ['.git'])

  return gitRoot ? trustLevelOf(projects, await mainRepoOf(gitRoot)) === 'trusted' : false
}

/** Настройки Codex и проект с его доверием - раз на скан, части читают уже готовое. */
export const codexSetup = async (context: ScanContext): Promise<CodexSetup> => {
  const { home, codexHome, projectPath, only } = context
  const user = await readToml(join(codexHome, 'config.toml'))

  if (!projectPath) return { home, codexHome, user, layers: [user], project: null, only: false }

  const markers = textsOf(user['project_root_markers']) ?? ROOT_MARKERS
  const [config, trusted, root] = await Promise.all([
    readToml(join(projectPath, '.codex', 'config.toml')),
    only ? true : isTrusted(user, projectPath),
    rootOf(projectPath, markers),
  ])

  return {
    home,
    codexHome,
    user,
    layers: only ? [config] : trusted ? [user, config] : [user],
    project: { path: projectPath, config, trusted, root },
    only,
  }
}
