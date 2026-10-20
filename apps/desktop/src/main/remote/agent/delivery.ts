import type { ShellBridge } from '../bridge/shell-bridge'
import {
  factKey,
  factSlot,
  forPhone,
  slotType,
  wantedBy,
  isOverview,
  pruneFacts,
  projectFact,
  keepRecentRuns,
  factFingerprint,
} from './facts'
import { fitted } from './fit'

/** Что устройство смотрит: один проект и, может быть, один разговор в нём (пусто - проект целиком). */
export type Subscription = { projectKey: string; wire: string; since: number }

export type DeliveryHost = {
  /** Запечатать тело кадра устройству и поставить в его очередь. */
  queue: (deviceId: string, body: Buffer) => void
  /** Устройства на линии: ключи есть и слово от них было недавно. */
  onTheLine: () => Set<string>
  bridge: ShellBridge
  /** Ключ проекта разговора; проект закрыт - null. */
  projectKeyOf: (conversationId: string) => string | null
  openProjectKeys: () => string[]
  /** Число смотрящих по проекту поменялось («◉ N» в ряду вкладок). */
  onWatchers: () => void
}

/**
 * Кто что получает (RelayClient.deliver в ACC). Лента разговора - только тем, кто его
 * смотрит; факты проекта - смотрящим проект, а лёгкие факты первого экрана - каждому на
 * линии. Факт уходит, только если изменился: стук телефона раз в 25 секунд ничего не стоит.
 */
export class Delivery {
  private readonly subscriptions = new Map<string, Subscription>()
  /** Последний факт каждого вида по проекту - для пришедшего позже. */
  private readonly facts = new Map<string, Map<string, string>>()
  /** Отпечатки того, что устройству уже слали: устройство, проект, слот. */
  private readonly sent = new Map<string, string>()

  constructor(private readonly host: DeliveryHost) {}

  /** Сколько устройств смотрит каждый проект. */
  watchers(): Map<string, number> {
    const counts = new Map<string, number>()

    for (const { projectKey } of this.subscriptions.values()) {
      counts.set(projectKey, (counts.get(projectKey) ?? 0) + 1)
    }

    return counts
  }

  /** Проекты, которые смотрят эти устройства (тяжёлые факты нужны только им). */
  watchedBy(devices: ReadonlySet<string>): Set<string> {
    return new Set(
      [...this.subscriptions]
        .filter(([deviceId]) => devices.has(deviceId))
        .map(([, subscription]) => subscription.projectKey),
    )
  }

  /** Сообщения про разговор - устройствам, которые смотрят именно его. */
  conversation(conversationId: string, messages: readonly string[]): void {
    const projectKey = this.host.projectKeyOf(conversationId)

    if (!projectKey) return

    const wire = this.host.bridge.wireOf(conversationId)

    for (const [deviceId, subscription] of this.subscriptions) {
      if (subscription.projectKey !== projectKey || subscription.wire !== wire) continue

      for (const message of messages) {
        if (wantedBy(message, wire)) this.send(deviceId, projectKey, message)
      }
    }
  }

  /** Новый факт проекта: запомнить и сказать тем, кому он что-то значит. */
  fact(projectKey: string, message: string): void {
    const type = projectFact(message)

    if (!type) return

    const kept = this.facts.get(projectKey) ?? new Map<string, string>()
    // Прогоны - по слоту на прогон: под одним ключом кадры двух прогонов чередовались бы.
    const slot = factSlot(type, message)

    kept.delete(slot)
    kept.set(slot, forPhone(type, message))
    keepRecentRuns(kept)
    this.facts.set(projectKey, kept)

    const told = new Set(this.watchersOf(projectKey))

    if (isOverview(type)) for (const deviceId of this.host.onTheLine()) told.add(deviceId)

    for (const deviceId of told) this.offerFact(deviceId, projectKey, slot)
  }

  /** Ответ на вопрос устройства (история, MCP) - ему одному, в конверте проекта. */
  answer(deviceId: string, projectKey: string, message: string): void {
    this.send(deviceId, projectKey, message)
  }

  /** Пришедшему - лёгкие факты всех проектов: первый экран телефона - про все сразу. */
  greet(deviceId: string): void {
    for (const projectKey of this.host.openProjectKeys()) {
      for (const slot of this.facts.get(projectKey)?.keys() ?? []) {
        if (isOverview(slotType(slot))) this.offerFact(deviceId, projectKey, slot)
      }
    }
  }

  /**
   * Устройство говорит, что смотрит: проект, разговор и номер, который у него есть.
   * Страница, сказавшая это, ничего не имеет - память о посланном стирается.
   */
  async subscribe(deviceId: string, subscription: Subscription): Promise<void> {
    this.subscriptions.set(deviceId, subscription)
    this.forgetFacts(deviceId)
    this.greet(deviceId)
    this.host.onWatchers()

    const { projectKey, wire, since } = subscription

    if (!this.host.openProjectKeys().includes(projectKey)) return

    for (const slot of this.facts.get(projectKey)?.keys() ?? [])
      this.offerFact(deviceId, projectKey, slot)

    const conversationId = wire ? this.host.bridge.conversationOf(wire) : null

    if (!conversationId) return

    const batch = await this.host.bridge.catchUp(conversationId, since)

    // Пока поднимался транскрипт, устройство могло уйти смотреть другое.
    if (this.subscriptions.get(deviceId) !== subscription) return

    for (const message of batch) this.send(deviceId, projectKey, message)
  }

  /** Разговор, на который устройство подписалось раньше, чем он родился, - родился: догнать. */
  async born(wire: string): Promise<void> {
    const conversationId = this.host.bridge.conversationOf(wire)

    if (!conversationId) return

    for (const [deviceId, subscription] of [...this.subscriptions]) {
      if (subscription.wire !== wire) continue

      const batch = await this.host.bridge.catchUp(conversationId, 0)

      if (this.subscriptions.get(deviceId) !== subscription) continue

      for (const message of batch) this.send(deviceId, subscription.projectKey, message)
    }
  }

  /** Всё, что устройству слали, - как не слали: новая страница, новые ключи, обвал очереди. */
  forgetFacts(deviceId: string): void {
    for (const key of this.sent.keys()) if (key.startsWith(`${deviceId}\0`)) this.sent.delete(key)
  }

  /** Устройство отпущено: ни подписки, ни памяти. */
  forget(deviceId: string): void {
    this.forgetFacts(deviceId)

    if (this.subscriptions.delete(deviceId)) this.host.onWatchers()
  }

  /** Связь погасла: подписки и память - с нуля. */
  clear(): void {
    this.subscriptions.clear()
    this.sent.clear()
    this.host.onWatchers()
  }

  private watchersOf(projectKey: string): string[] {
    return [...this.subscriptions]
      .filter(([, item]) => item.projectKey === projectKey)
      .map(([deviceId]) => deviceId)
  }

  private offerFact(deviceId: string, projectKey: string, slot: string) {
    const message = this.facts.get(projectKey)?.get(slot)

    if (!message) return

    const key = factKey(deviceId, `${projectKey}\0${slot}`)
    const print = factFingerprint(message)

    if (this.sent.get(key) === print) return

    this.sent.set(key, print)
    this.send(deviceId, projectKey, message)
    pruneFacts(this.sent, new Set([...this.subscriptions.keys(), ...this.host.onTheLine()]))
  }

  private send(deviceId: string, projectKey: string, message: string) {
    const body = fitted(projectKey, message)

    if (body) this.host.queue(deviceId, body)
  }
}
