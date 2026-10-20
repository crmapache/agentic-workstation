/** Окно счёта - минута. */
export const WINDOW_MS = 60_000

export const DEFAULT_PER_MINUTE = 30

/** Ничто честное с телефона не весит больше кадра; фото идёт частями, каждая - отдельно. */
export const MAX_MESSAGE_BYTES = 256 * 1024

/** И сколько за минуту: самое тяжёлое честное - сообщение с фото и его повтор после обрыва. */
export const MAX_BYTES_PER_MINUTE = 8 * 1024 * 1024

/**
 * Сколько раз в минуту устройство может просить одно и то же (как RemoteLimits в ACC).
 * Канал умеет писать агенту, у которого шелл на этой машине: числа отвечают на вопрос,
 * что успеет телефон в чужих руках. Пять ответов на разрешения за десять секунд -
 * обычное утро, пять сообщений за десять секунд - не человек печатает.
 */
export const PER_MINUTE: Readonly<Record<string, number>> = {
  prompt: 10,
  queuePrompt: 10,
  newSession: 15,
  resumeSession: 15,
  permissionDecision: 40,
  planDecision: 40,
  askAnswer: 40,
  askDismiss: 40,
  stop: 20,
  kill: 10,
  stopTask: 20,
  sideQuestion: 10,
  ready: 60,
  revoked: 6,
  sessionInit: 12,
  search: 120,
  searchAi: 10,
  mcpList: 20,
  mcpReconnect: 10,
  mcpAuthenticate: 5,
  mcpAdd: 5,
  mcpRemove: 5,
  pluginList: 10,
  marketplaceList: 10,
  accountList: 20,
  recentHistory: 20,
  accountUse: 5,
  accountForget: 5,
  accountLogout: 5,
}

/** Счёт по устройству и виду запроса, и по весу - отдельно: сотня мелких и одно огромное - разное. */
export class RemoteLimits {
  private readonly windows = new Map<string, number[]>()
  private readonly volume = new Map<string, { at: number; bytes: number }[]>()

  allow(deviceId: string, kind: string, now = Date.now()): boolean {
    const limit = PER_MINUTE[kind] ?? DEFAULT_PER_MINUTE
    const key = `${deviceId}\0${kind}`
    const recent = (this.windows.get(key) ?? []).filter((at) => now - at <= WINDOW_MS)

    if (recent.length >= limit) {
      this.windows.set(key, recent)

      return false
    }

    this.windows.set(key, [...recent, now])

    return true
  }

  allowBytes(deviceId: string, bytes: number, now = Date.now()): boolean {
    if (bytes > MAX_MESSAGE_BYTES) return false

    const recent = (this.volume.get(deviceId) ?? []).filter((entry) => now - entry.at <= WINDOW_MS)
    const total = recent.reduce((sum, entry) => sum + entry.bytes, 0)

    if (total + bytes > MAX_BYTES_PER_MINUTE) {
      this.volume.set(deviceId, recent)

      return false
    }

    this.volume.set(deviceId, [...recent, { at: now, bytes }])

    return true
  }

  /** Устройства больше нет - его счётчики не должны занимать место. */
  forget(deviceId: string): void {
    for (const key of this.windows.keys())
      if (key.startsWith(`${deviceId}\0`)) this.windows.delete(key)

    this.volume.delete(deviceId)
  }
}
