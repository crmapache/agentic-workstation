import { stat } from 'node:fs/promises'
import { join } from 'node:path'

import type { CodexHookView, ProjectHarnessView } from '@shared/project-harness'
import { HARNESS_FILE } from '@shared/project-harness'

import { hasHarnessFile, setHarnessReadOnly } from './harness-file'
import type { HarnessPolicy, ProjectHarness, HarnessPolicies } from './project-harness'

export type HarnessDeskHost = {
  harness: ProjectHarness
  /** Хуки Codex проекта глазами его чистого профиля; Codex нет или молчит - null. */
  codexHooks: (policy: HarnessPolicy) => Promise<CodexHookView[] | null>
}

/** Настройка проектов для служб IDE: спросить о папке и показать или поменять в окне. */
export type ProjectHarnessParts = { policies: HarnessPolicies; desk: HarnessDesk }

const mtimeOf = (path: string): Promise<number> =>
  stat(path).then(
    (info) => info.mtimeMs,
    () => 0,
  )

/**
 * Настройка «только проектный харнес» для вида Harness (ADR 0319): что показать и что нажал
 * человек. Своих инструментов у ИИ сюда нет: зовут только каналы окна.
 */
export class HarnessDesk {
  /** Хуки по проектам: ради них поднимается процесс Codex, а вид спрашивают часто. */
  private readonly hooks = new Map<string, { print: string; found: CodexHookView[] | null }>()

  constructor(private readonly host: HarnessDeskHost) {}

  get isBroken(): boolean {
    return !this.host.harness.isReadable
  }

  async view(projectPath: string): Promise<ProjectHarnessView> {
    const { harness } = this.host
    const owner = harness.ownerOf(projectPath)
    const policy = this.isBroken ? null : harness.policyOf(projectPath)

    return {
      isOn: policy !== null,
      isBroken: this.isBroken,
      origin: owner === projectPath ? null : owner,
      hasFile: await hasHarnessFile(owner),
      codexHooks: policy && (await this.hooksOf(policy)),
    }
  }

  /** Работает ли проект без личного слоя - скану; настройка не читается - судить не о чем. */
  isOnlyIn(projectPath: string): boolean {
    return !this.isBroken && this.host.harness.policyOf(projectPath) !== null
  }

  async set(projectPath: string, isOn: boolean): Promise<void> {
    await this.host.harness.set(projectPath, isOn)
  }

  /** HARNESS.md проекта без личного слоя: пометку ставит IDE, и её редактору она не помеха. */
  isEditable(projectPath: string, path: string): boolean {
    return path === HARNESS_FILE && this.host.harness.isIsolated(projectPath)
  }

  /**
   * Запись файла редактором IDE. Для HARNESS.md проекта без личного слоя пометка «только чтение»
   * снимается на время записи (Windows не даёт заменить такой файл) и возвращается, чем бы она ни
   * кончилась. Прочие файлы - как есть.
   */
  async writing<T>(projectPath: string, path: string, write: () => Promise<T>): Promise<T> {
    if (!this.isEditable(projectPath, path)) return write()

    await setHarnessReadOnly(projectPath, false)

    try {
      return await write()
    } finally {
      await setHarnessReadOnly(projectPath, true)
    }
  }

  private async hooksOf(policy: HarnessPolicy): Promise<CodexHookView[] | null> {
    const dir = join(policy.root, '.codex')
    const print = JSON.stringify([
      await mtimeOf(join(dir, 'hooks.json')),
      await mtimeOf(join(dir, 'config.toml')),
    ])
    const known = this.hooks.get(policy.root)

    // Не ответил - спросить снова: Codex могли поставить только что.
    if (known?.print === print && known.found) return known.found

    const found = await this.host.codexHooks(policy).catch(() => null)

    this.hooks.set(policy.root, { print, found })

    return found
  }
}
