import type { ProjectFileList } from '@shared/search'
import type { WorkspaceState } from '@shared/workspace'

import type { Delivery } from '../agent/delivery'
import type { ClaudeService } from '../../claude/claude-service'
import { readHead } from '../../git/git-head'
import { readPullRequest } from '../../git/git-pull-request'
import { openProjectKey } from './inventory'
import {
  filesFact,
  usageFact,
  localeFact,
  projectFact,
  commandsFact,
  calmColorsFact,
  commandHintsFact,
  customModelsFact,
} from './project-facts'

/** Ветку и PR спрашивать не чаще: PR - это поход `gh` к GitHub. */
const GIT_EVERY_MS = 60_000

/** Список файлов - не чаще (как медленный круг ACC): агент мог создать новые, но не каждую секунду. */
const FILES_EVERY_MS = 60_000

/**
 * Факты открытых проектов для телефона: дешёвые (команды, лимиты, свои модели, язык,
 * цвет шкал) - из состояния разговоров на каждую перемену; ветка и PR - с диска и GitHub,
 * не чаще раза в минуту на проект; список файлов для «@» - только смотрящим проект, тоже
 * не чаще раза в минуту. Отправку и «не изменилось - не слать» решает Delivery.
 */
export class FactsDesk {
  private readonly gitAsked = new Map<string, number>()
  private readonly filesAsked = new Map<string, number>()

  constructor(
    private readonly claude: ClaudeService,
    private readonly workspace: { getState: () => WorkspaceState },
    private readonly delivery: Delivery,
    /** Файлы проекта - те же, что у «Поиска везде» (main/search). */
    private readonly listFiles: (rootPath: string) => Promise<ProjectFileList>,
  ) {}

  refreshCheap(): void {
    const state = this.claude.getState()
    const { current } = state.accounts
    const usage = usageFact(current, state.accounts.usage[current])

    for (const { rootPath } of this.workspace.getState().projects) {
      const key = openProjectKey(rootPath)
      const commands = state.commandsByProject[rootPath] ?? []

      this.delivery.fact(key, customModelsFact(state.prefs.customModels))
      this.delivery.fact(key, localeFact())
      this.delivery.fact(key, calmColorsFact(state.prefs.gaugeVivid))
      if (commands.length > 0) this.delivery.fact(key, commandsFact(commands))
      if (commands.length > 0) this.delivery.fact(key, commandHintsFact(commands))
      if (usage) this.delivery.fact(key, usage)
    }
  }

  /** Ветка и PR каждого открытого проекта; force - не ждать минуты (телефон только пришёл). */
  refreshGit(force = false): void {
    const now = Date.now()

    for (const { rootPath } of this.workspace.getState().projects) {
      if (!force && now - (this.gitAsked.get(rootPath) ?? 0) < GIT_EVERY_MS) continue

      this.gitAsked.set(rootPath, now)
      void this.readGit(rootPath)
    }
  }

  /**
   * Список файлов проектов, которые смотрят (ключи открытых проектов): тяжёлый факт едет
   * только смотрящим, и спрашивать git ради проекта, в который никто не смотрит, незачем.
   */
  refreshFiles(projectKeys: ReadonlySet<string>): void {
    const now = Date.now()

    for (const { rootPath } of this.workspace.getState().projects) {
      const key = openProjectKey(rootPath)

      if (!projectKeys.has(key) || now - (this.filesAsked.get(rootPath) ?? 0) < FILES_EVERY_MS)
        continue

      this.filesAsked.set(rootPath, now)
      void this.listFiles(rootPath)
        .then((list) => this.delivery.fact(key, filesFact(list.paths)))
        .catch((error: unknown) => console.warn('[remote] файлы проекта не прочитались:', error))
    }
  }

  private async readGit(rootPath: string) {
    try {
      const head = await readHead(rootPath)

      if (!head) return

      const branch = head.kind === 'branch' ? head.name : head.commit
      const pullRequest = head.kind === 'branch' ? await readPullRequest(rootPath) : null

      this.delivery.fact(openProjectKey(rootPath), projectFact(branch, pullRequest))
    } catch (error) {
      console.warn('[remote] ветка проекта не прочиталась:', error)
    }
  }
}
