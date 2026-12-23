/**
 * Готовые ответы в памяти: страница и её комментарии одинаковы для всех гостей, а собирать их заново на
 * каждый запрос - работа, которой один звонящий занял бы весь процесс. Метка (версия) решает, свежий ли
 * ответ; самое давнее уходит, когда байт набралось больше потолка.
 */
export class ByteCache<T extends { bytes: number }> {
  private readonly held = new Map<string, { stamp: string; value: T }>()
  private readonly maxBytes: number
  private total = 0

  constructor(maxBytes: number) {
    this.maxBytes = maxBytes
  }

  /** Готовый ответ этой версии; null - его ещё не собирали или он устарел. */
  find(key: string, stamp: string): T | null {
    const known = this.held.get(key)
    if (known?.stamp !== stamp) return null
    // Свежий по порядку - последний: вытесняется тот, кого дольше не спрашивали.
    this.held.delete(key)
    this.held.set(key, known)

    return known.value
  }

  put(key: string, stamp: string, value: T): T {
    this.drop(key)
    this.held.set(key, { stamp, value })
    this.total += value.bytes
    for (const old of this.held.keys()) {
      if (this.total <= this.maxBytes || old === key) break
      this.drop(old)
    }

    return value
  }

  private drop(key: string) {
    const known = this.held.get(key)
    if (!known) return
    this.held.delete(key)
    this.total -= known.value.bytes
  }
}
