/**
 * Кто, кроме вкладок, идёт за аккаунтом в работе у панели провайдера: прогоны сценариев
 * (ADR 0174). Споткнувшийся слушатель не мешает остальным и переезду вкладок.
 */
export class AccountFollowers {
  private readonly listeners: (() => void)[] = []

  add(listener: () => void): void {
    this.listeners.push(listener)
  }

  /** Аккаунт в работе сменился. */
  tell(): void {
    for (const listener of this.listeners) {
      try {
        listener()
      } catch (error) {
        console.warn('[accounts] переезд за аккаунтом в работе споткнулся:', error)
      }
    }
  }
}
