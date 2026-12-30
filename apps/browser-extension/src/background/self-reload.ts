import { shouldReload } from '../common/build-id'

export type SelfReloadDeps = {
  /** Сборка, которая сейчас работает. */
  own: string
  /** Агент работает в этом профиле: перезагрузка сняла бы его отладчики посреди дела. */
  isBusy: () => boolean
  /** Сборка, ради которой уже перезагружались. */
  tried: () => Promise<string | null>
  reload: (build: string) => Promise<void>
}

/**
 * Перезагрузка расширения на сборку, которую IDE положила в папку (ADR 0040). Агент как раз работает -
 * сборка запоминается и ждёт: IDE называет её один раз, в welcome, и пропущенная так и осталась бы
 * пропущенной до перезапуска Chrome.
 */
export class SelfReload {
  private offered: string | null = null

  constructor(private readonly deps: SelfReloadDeps) {}

  /** IDE назвала сборку в папке; null - сама не знает, и прежде названная остаётся в силе. */
  async offer(build: string | null): Promise<void> {
    if (build) this.offered = build

    await this.check()
  }

  /** Перезагрузиться, если есть на что и агент не работает. */
  async check(): Promise<void> {
    const { offered } = this

    if (!offered || this.deps.isBusy()) return

    if (!shouldReload(this.deps.own, offered, await this.deps.tried())) return

    // Пока читали хранилище, агент мог начать работу.
    if (!this.deps.isBusy()) await this.deps.reload(offered)
  }
}
