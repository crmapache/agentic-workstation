import type { ElsewhereProject } from '@shared/settings-sync'
import type { WorkspaceState } from '@shared/workspace'

import type { SettingValue, SettingSource, SettingValues } from '../setting-source'
import { nameParts } from '../setting-source'

const PROJECT = 'projects/list/'
const FAVORITE = 'projects/favorite/'

/** Сколько верить прочитанному origin: меняют его редко, а сверка идёт на каждую правку. */
const REPOS_TTL_MS = 5 * 60_000

/** Репозиторий проекта: key - адрес без способа доступа, url - откуда его клонировать. */
export type ProjectRepo = { key: string; url: string }

type Setup = {
  workspace: () => WorkspaceState
  /** origin папки; null - без репозитория: такой проект на другом компьютере не узнать. */
  repoOf: (rootPath: string) => Promise<ProjectRepo | null>
  favorites: {
    all: (rootPath: string) => readonly string[]
    set: (rootPath: string, paths: readonly string[], favorite: boolean) => Promise<unknown>
    changed: (rootPath: string) => void
  }
}

/** Адрес репозитория в имени настройки стоит одним куском: свои «/» у него есть, у имени - тоже. */
const inName = encodeURIComponent
const fromName = (part: string | undefined): string => {
  try {
    return decodeURIComponent(part ?? '')
  } catch {
    return ''
  }
}

/**
 * Проекты и избранное между компьютерами (ADR 0280). Проект узнаётся по origin: папка у каждого
 * компьютера своя. Список только растёт - закрытая вкладка ничего не значит для другого компьютера,
 * убирает проект из него человек. Избранное едет путём от корня.
 */
export class ProjectSources {
  /** Папка каждого репозитория здесь; две копии одного репозитория - ни одной: непонятно, чьё это. */
  private folders = new Map<string, string>()
  private repos = new Map<string, ProjectRepo>()
  private readAt = 0

  constructor(private readonly setup: Setup) {}

  /** Проекты открыли или закрыли: спросить git заново. */
  stale() {
    this.readAt = 0
  }

  /** Репозитории открытых и недавних проектов. git - процесс на проект: чаще раза в REPOS_TTL_MS незачем. */
  async refresh(): Promise<void> {
    if (Date.now() - this.readAt < REPOS_TTL_MS) return

    this.readAt = Date.now()
    const { projects, recentProjects } = this.setup.workspace()
    const places = [...projects.filter((project) => !project.home), ...recentProjects]
    const found = await Promise.all(
      places.map(async ({ rootPath }) => [rootPath, await this.setup.repoOf(rootPath)] as const),
    )
    const folders = new Map<string, string | null>()

    this.repos = new Map()
    for (const [rootPath, repo] of found) {
      if (!repo) continue
      this.repos.set(rootPath, repo)
      folders.set(repo.key, folders.has(repo.key) ? null : rootPath)
    }
    this.folders = new Map(
      [...folders].filter((pair): pair is [string, string] => pair[1] !== null),
    )
  }

  sources(): SettingSource[] {
    return [this.list(), this.favorite()]
  }

  /** Проекты аккаунта, которых на этом компьютере нет. */
  elsewhere(values: ReadonlyMap<string, SettingValue>): ElsewhereProject[] {
    const here = new Set([...this.repos.values()].map((repo) => repo.key))

    return [...values]
      .flatMap(([name, value]) => {
        const key = name.startsWith(PROJECT) ? fromName(name.slice(PROJECT.length)) : ''
        const { name: title, url } = (value ?? {}) as Partial<ElsewhereProject>

        return key && !here.has(key) && typeof title === 'string' && typeof url === 'string'
          ? [{ key, name: title, url }]
          : []
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  static nameOf(key: string): string {
    return `${PROJECT}${inName(key)}`
  }

  private list(): SettingSource {
    const isHere = (name: string) =>
      [...this.repos.values()].some((repo) => ProjectSources.nameOf(repo.key) === name)

    return {
      group: 'projects',
      prefix: PROJECT,
      knows: isHere,
      read: (): SettingValues => {
        const { projects, recentProjects } = this.setup.workspace()

        return Object.fromEntries(
          [...recentProjects, ...projects].flatMap(({ name, rootPath }) => {
            const repo = this.repos.get(rootPath)

            return repo ? [[ProjectSources.nameOf(repo.key), { name, url: repo.url }]] : []
          }),
        )
      },
      // Имя вкладки - по папке этого компьютера: чужое сюда не ставится.
      apply: () => undefined,
    }
  }

  private favorite(): SettingSource {
    const { favorites } = this.setup
    const folderOf = (name: string) => this.folders.get(fromName(nameParts(name, FAVORITE)[0]))

    return {
      group: 'projects',
      prefix: FAVORITE,
      knows: (name) => folderOf(name) !== undefined,
      // Папку перенесли или клонировали заново: пустое избранное в ней - не «человек всё снял».
      place: folderOf,
      read: () =>
        Object.fromEntries(
          [...this.folders].flatMap(([key, rootPath]) =>
            favorites
              .all(rootPath)
              .map((path) => [`${FAVORITE}${inName(key)}/${inName(path)}`, true] as const),
          ),
        ),
      apply: async (changes) => {
        const touched = new Set<string>()

        for (const [name, value] of changes) {
          const rootPath = folderOf(name)
          const path = fromName(nameParts(name, FAVORITE)[1])
          if (!rootPath || !path) continue

          await favorites.set(rootPath, [path], value !== undefined)
          touched.add(rootPath)
        }
        for (const rootPath of touched) favorites.changed(rootPath)
      },
    }
  }
}

/** Адрес для клонирования без имени и пароля в нём: `https://token@host/…` - это секрет. */
export const cloneUrl = (url: string): string =>
  /^https?:\/\//i.test(url.trim()) ? url.trim().replace(/^(https?:\/\/)[^@/]+@/i, '$1') : url.trim()
