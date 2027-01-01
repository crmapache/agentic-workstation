import { stat } from 'node:fs/promises'
import { join } from 'node:path'

import type { CodexHookView, HarnessFileView, ProjectHarnessView } from '@shared/project-harness'
import { HARNESS_FILE } from '@shared/project-harness'

import { harnessDiff, readHarnessFile, setHarnessReadOnly } from './harness-file'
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
      file: await this.fileOf(owner),
      codexHooks: policy && (await this.hooksOf(policy)),
    }
  }

  /** Ключи хуков, которые Codex сейчас запустит, - скану; обычный проект - null. */
  async scanned(projectPath: string): Promise<{ approvedHooks: ReadonlySet<string> } | null> {
    const policy = this.isBroken ? null : this.host.harness.policyOf(projectPath)

    if (!policy) return null

    const hooks = (await this.hooksOf(policy)) ?? []

    return {
      approvedHooks: new Set(
        hooks.filter((hook) => hook.state === 'approved').map((hook) => hook.key),
      ),
    }
  }

  async set(projectPath: string, isOn: boolean): Promise<void> {
    await this.host.harness.set(projectPath, isOn)
  }

  /** Подтвердить файл в том виде, что был на экране; поменялся - ничего, вид покажет новый. */
  async approveFile(projectPath: string, hash: string): Promise<void> {
    await this.host.harness.approve(projectPath, hash)
  }

  /** Одобрить показанные хуки: отпечаток сверяется с нынешним, чужого ключа список не примет. */
  async approveHooks(projectPath: string, hashes: readonly string[]): Promise<void> {
    const { harness } = this.host
    const policy = harness.policyOf(projectPath)

    if (!policy) return

    const shown = new Set(hashes)
    const hooks = (await this.hooksOf(policy)) ?? []

    await harness.approveCodexHooks(
      projectPath,
      Object.fromEntries(
        hooks
          .filter((hook) => hook.state === 'approved' || shown.has(hook.hash))
          .map((hook) => [hook.key, hook.hash]),
      ),
    )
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

  private async fileOf(root: string): Promise<HarnessFileView> {
    const [file, approved] = [await readHarnessFile(root), this.host.harness.approvedOf(root)]

    if (!file) {
      return { status: 'missing', hash: null, approvedAt: approved?.at ?? null, diff: [] }
    }

    if (!approved) return { status: 'new', hash: file.hash, approvedAt: null, diff: [] }

    const isSame = approved.hash === file.hash

    return {
      status: isSame ? 'approved' : 'changed',
      hash: file.hash,
      approvedAt: approved.at,
      diff: isSame ? [] : harnessDiff(approved.text, file.text),
    }
  }

  private async hooksOf(policy: HarnessPolicy): Promise<CodexHookView[] | null> {
    const dir = join(policy.root, '.codex')
    const print = JSON.stringify([
      await mtimeOf(join(dir, 'hooks.json')),
      await mtimeOf(join(dir, 'config.toml')),
      policy.codexHooks,
    ])
    const known = this.hooks.get(policy.root)

    // Не ответил - спросить снова: Codex могли поставить только что.
    if (known?.print === print && known.found) return known.found

    const found = await this.host.codexHooks(policy).catch(() => null)

    this.hooks.set(policy.root, { print, found })

    return found
  }
}
