import type { TaskInstructions } from '@shared/tasks'

import type { Environment } from '../../process/shell-env'
import { guardHarnessFile } from '../../project-harness/harness-file'
import type { HarnessRuntime } from '../../project-harness/harness-runtime'
import type { HarnessPolicy } from '../../project-harness/project-harness'
import { ideSkillsDir } from '../../skills/ide-skill'
import { levelLaunch } from './instruction-level'
import type { CleanFork } from './transcript-clean'
import { dropForkCopies, TranscriptCleaner } from './transcript-clean'

export type ClaudeLaunchRequest = {
  /** Уровень задания; чат и сценарий - без него. */
  level?: TaskInstructions | undefined
  cwd: string
  /** Проект, от имени которого идёт работа: у очереди в worktree - исходный. */
  projectPath: string
  sessionId: string
  resume: boolean
  fork?: CleanFork | null | undefined
}

/** Что харнес добавляет процессу Claude Code и что сделать, когда процесс кончился. */
export type ClaudeHarnessLaunch = {
  args: string[]
  env: Environment
  /** Форк - от чистой копии источника, если личное в проекте отрезано. */
  fork: CleanFork | null
  isIsolated: boolean
  exited: () => void
}

/**
 * Харнес процесса Claude Code: уровень инструкций и очистка прошлого разговора. Один путь на
 * вкладки, форки, сценарии и задания (ADR 0319). Отрезать не вышло - HarnessRefusal до подъёма.
 */
export class ClaudeIsolation {
  private readonly cleaner: TranscriptCleaner

  constructor(private readonly runtime: HarnessRuntime) {
    this.cleaner = new TranscriptCleaner(runtime.book)
    void dropForkCopies(runtime.dataDir).catch(() => undefined)
  }

  /** Скиллы IDE в её данных - для подсказки «/» в проекте без личного слоя. */
  get skillsDir(): string {
    return ideSkillsDir(this.runtime.dataDir)
  }

  policyOf(path: string): HarnessPolicy | null {
    return this.runtime.harness.policyOf(path)
  }

  /** Отрезан ли в проекте личный слой - тем, кто сам читает настройки Claude Code. */
  isIsolated(path: string): boolean {
    return this.runtime.harness.isIsolated(path)
  }

  async prepare(request: ClaudeLaunchRequest): Promise<ClaudeHarnessLaunch> {
    const { level, cwd, projectPath, sessionId, resume } = request
    const { dataDir } = this.runtime
    const policy = this.policyOf(projectPath) ?? this.policyOf(cwd)
    const fork = request.fork ?? null
    const launch = await levelLaunch({ level, cwd, dataDir, policy })

    if (!policy) return { ...launch, fork, isIsolated: false, exited: () => undefined }

    const place = { cwd, root: policy.root, dataDir }

    // git мог вернуть файлу обычные права: пометка «только чтение» - на каждом запуске.
    await guardHarnessFile(policy.root, cwd)

    // Форк, который уже говорил, продолжается своим транскриптом.
    if (resume) await this.cleaner.beforeResume(sessionId, place)

    const cleaned = fork && !resume ? await this.cleaner.beforeFork(fork, place) : null

    return {
      ...launch,
      fork: cleaned?.fork ?? fork,
      isIsolated: true,
      exited: () => {
        void cleaned?.done().catch(() => undefined)
        void this.cleaner.afterExit(sessionId, cwd).catch(() => undefined)
      },
    }
  }
}
