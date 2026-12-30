import { randomUUID } from 'node:crypto'

import { isRecord } from '@shared/records'
import type { JoinedKey, JoinFault, ShareOffer, SharingView, ShareRequest } from '@shared/sharing'

import type { JsonFile } from '../storage/json-file'
import type { SocketLike } from '../remote/link/relay-link'
import type { Vault } from '../remote/store/remote-store'
import type { Envelope } from '../remote/wire/frame'
import type { GuestTarget, HostDeskDeps } from './host-desk'
import { HostDesk } from './host-desk'
import type { SharingLinks } from './sharing-view'
import { joinedKeys, sharingView } from './sharing-view'
import { GuestLink } from './link/guest-link'
import { HostLink } from './link/host-link'
import type { KeyStatus } from './link/share-messages'
import { ShareNode } from './link/share-node'
import { dayOf } from './store/share-days'
import type { StoredSharing } from './store/sharing-state'
import { SharingStore } from './store/sharing-store'
import type { Channel } from './wire/channels'
import { BATCH_MS } from './wire/channels'
import { parseShareKey, formatShareKey } from './wire/share-key'
import { joinLocal } from './wire/tunnel'

export type GuestPorts = Partial<Record<GuestTarget, number>>

export type SharingDeps = {
  file: JsonFile<StoredSharing>
  vault: Vault
  relayUrl: string
  machine: () => { label: string; app: string }
  startAgent: HostDeskDeps['startAgent']
  whoIs?: HostDeskDeps['whoIs']
  /** Ключа больше нет: профиль гостя у хозяина - тоже. */
  forget?: (keyId: string) => void
  /** Чем здесь можно поделиться: свои аккаунты панелей. */
  offers: () => ShareOffer[]
  onView: (view: SharingView) => void
  createSocket?: (url: string) => SocketLike
  now?: () => number
  beatMs?: number
}

/** Такт связи: подтверждения, стук, сроки ключей. */
const BEAT_MS = 1000

const VIEW_DEBOUNCE_MS = 50

/**
 * Общие аккаунты IDE (ADR 0309): выпуск и отзыв ключей, чужие ключи, одна линия до релея на всё.
 * Пока ключей нет, IDE на релей не звонит вовсе.
 */
export class SharingService {
  private node: ShareNode | null = null
  private host: HostLink | null = null
  private readonly guests = new Map<string, GuestLink>()
  private readonly agents: HostDesk
  /** Что гостям сказано о ключах: на паузе ли, есть ли ещё потолок. */
  private readonly told = new Map<string, KeyStatus>()
  private readonly expired = new Set<string>()
  private day = ''
  private readonly ports = new Map<string, GuestPorts>()
  private beat: NodeJS.Timeout | null = null
  private viewTimer: NodeJS.Timeout | null = null
  private readonly links: SharingLinks = {
    isGuestOnline: (id) => this.host?.isOnline(id) ?? false,
    linkState: (id) => this.guests.get(id)?.state,
  }

  private constructor(
    private readonly store: SharingStore,
    private readonly deps: SharingDeps,
  ) {
    this.agents = new HostDesk({
      store,
      startAgent: deps.startAgent,
      whoIs: deps.whoIs,
      openTo: (id, request) => this.host?.openTo(id, request) ?? null,
      changed: () => this.viewSoon(),
    })
  }

  static async load(deps: SharingDeps): Promise<SharingService> {
    const service = new SharingService(
      await SharingStore.load(deps.file, deps.vault, deps.now),
      deps,
    )

    if (service.store.isUsed) service.start()

    return service
  }

  view(): SharingView {
    return sharingView(this.store, this.links, this.deps.offers())
  }

  /** Чужие ключи без остального вида: свои аккаунты для него спрашивают у панелей. */
  joined(): JoinedKey[] {
    return joinedKeys(this.store, this.links)
  }

  /** Выпустить ключ на свой аккаунт из списка; текст ключа есть только в этом ответе. */
  async share(request: ShareRequest): Promise<{ key: string; view: SharingView }> {
    const { provider, accountId } = request
    const isOffered = this.deps
      .offers()
      .some((offer) => offer.provider === provider && offer.accountId === accountId)

    if (!isOffered) throw new Error('Этим аккаунтом сейчас не поделиться')

    const who = (await this.deps.whoIs?.(provider, accountId)) ?? ''
    const key = this.store.issue(request, who)

    try {
      await this.store.flush()
    } catch (error) {
      this.store.withdraw(key.id)
      throw error
    }

    this.start()

    return { key: formatShareKey(key), view: await this.saved() }
  }

  /** Пауза гасит и идущую работу: иначе «поставил на паузу» не значило бы ничего ещё час. */
  setPaused(id: string, paused: boolean): Promise<SharingView> {
    // Снял паузу после смены аккаунта - делится уже новым: кто в нём, запомнит первый запуск.
    const allowed = !paused && this.store.find(id)?.replaced ? { replaced: false, who: '' } : {}

    this.store.patch(id, { paused, ...allowed })
    if (paused) this.agents.closeAll(id, 'paused')

    return this.saved()
  }

  rename(id: string, label: string): Promise<SharingView> {
    this.store.patch(id, { label })

    return this.saved()
  }

  setLimit(id: string, dailyTokens: number | null): Promise<SharingView> {
    this.store.patch(id, { dailyTokens })

    return this.saved()
  }

  /** Отозвать: сначала ключ перестаёт пускать, потом гаснет работа и уходит слово гостю. */
  revoke(id: string): Promise<SharingView> {
    this.store.revoke(id)
    this.agents.closeAll(id, 'revoked')
    this.host?.dismiss(id, 'revoked')
    this.deps.forget?.(id)

    return this.saved()
  }

  async join(text: string): Promise<{ fault: JoinFault | null; view: SharingView }> {
    const key = parseShareKey(text)

    if (typeof key === 'string') return { fault: key, view: this.view() }
    if (this.store.joined.some((known) => known.id === key.id)) {
      return { fault: 'known', view: this.view() }
    }
    if (this.store.find(key.id)) return { fault: 'own', view: this.view() }

    this.store.join(key)
    this.start()
    this.addGuest(key.id)

    return { fault: null, view: await this.saved() }
  }

  leave(id: string): Promise<SharingView> {
    this.guests.get(id)?.dispose()
    this.guests.delete(id)
    this.store.leave(id)
    if (!this.store.isUsed) this.hangUp()

    return this.saved()
  }

  retry(id: string): SharingView {
    this.guests.get(id)?.retry()

    return this.view()
  }

  /**
   * Поднять агента у хозяина. ports - службы этого компьютера, до которых агенту можно дойти, пока
   * открыт этот канал. Хозяин не на связи - null.
   */
  openAgent(id: string, request: Record<string, unknown>, ports: GuestPorts): Channel | null {
    const session = randomUUID()
    const channel = this.guests.get(id)?.open({ ...request, kind: 'process', session }) ?? null

    if (!channel) return null

    this.ports.set(session, ports)
    channel.whenClosed(() => this.ports.delete(session))

    return channel
  }

  async shutdown(): Promise<void> {
    if (this.viewTimer) clearTimeout(this.viewTimer)

    this.hangUp()
    await this.store.flush()
  }

  /** Решение легло на диск - ответ; панели узнают о нём вместе с окном. */
  private async saved(): Promise<SharingView> {
    this.viewSoon()
    await this.store.flush()

    return this.view()
  }

  /** Говорить больше не с кем (или IDE выходит): релею тоже незачем нас держать. */
  private hangUp() {
    if (this.beat) clearInterval(this.beat)

    this.host?.dispose()
    for (const guest of this.guests.values()) guest.dispose()
    this.guests.clear()
    this.node?.stop()
    this.beat = null
    this.host = null
    this.node = null
  }

  private start() {
    if (this.node) return

    const address = this.store.address()
    const { label, app } = this.deps.machine()

    this.node = new ShareNode({
      address,
      signing: this.store.signing(),
      relayUrl: this.deps.relayUrl,
      createSocket:
        this.deps.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike),
      onFrame: (envelope) => this.receive(envelope),
      onLost: (from) => {
        this.host?.lost(from)
        for (const guest of this.guests.values()) if (guest.hostAddress.equals(from)) guest.lost()
      },
      onUp: () => {
        for (const guest of this.guests.values()) guest.call()
      },
      onDown: () => {
        this.host?.relayDown()
        for (const guest of this.guests.values()) guest.relayDown()
        this.viewSoon()
      },
    })
    this.host = new HostLink({
      address,
      identity: this.store.identity(),
      self: { label, app },
      post: (frame) => this.node?.post(frame) ?? false,
      book: {
        secretOf: (id) => this.store.secretOf(id),
        admit: (id, guest, staticPub) => this.store.admit(id, guest, staticPub),
      },
      onOpen: this.agents.opened,
      statusOf: this.agents.statusOf,
      batchMs: () => this.node?.batchMs() ?? BATCH_MS,
      onGuest: (id, guest) => this.guestMoved(id, guest),
      ...(this.deps.now && { now: this.deps.now }),
    })
    for (const { id } of this.store.joined) this.addGuest(id)
    this.beat = setInterval(() => this.tick(), this.deps.beatMs ?? BEAT_MS)
    this.beat.unref()
    this.node.start()
  }

  private addGuest(id: string) {
    const known = this.store.joined.find((key) => key.id === id)
    const secret = this.store.secretOf(id)

    // Секрет не открылся (другой Mac, новая связка ключей): окно покажет ключ неживым.
    if (!known || !secret) return

    const { label, app } = this.deps.machine()
    const link = new GuestLink({
      key: { provider: known.provider, id, host: known.host, secret },
      address: this.store.address(),
      identity: this.store.identity(),
      self: { label, app },
      post: (frame) => this.node?.post(frame) ?? false,
      onOpen: (channel, request) => this.tunnelled(channel, request),
      batchMs: () => this.node?.batchMs() ?? BATCH_MS,
      onState: (state) => {
        if (state.kind === 'online') this.store.nameHost(id, state.host.label)
        this.viewSoon()
      },
      ...(this.deps.now && { now: this.deps.now }),
    })

    this.guests.set(id, link)
    link.call()
  }

  private receive(envelope: Envelope) {
    for (const guest of this.guests.values()) {
      if (guest.hostAddress.equals(envelope.from) && guest.receive(envelope)) return
    }

    this.host?.receive(envelope)
  }

  private tick() {
    this.node?.tick()

    for (const key of this.store.shared) {
      if (this.store.isExpired(key)) this.expire(key.id)

      const status = this.agents.statusOf(key.id)

      if (this.told.get(key.id) !== status) {
        this.told.set(key.id, status)
        this.host?.tell(key.id)
        this.viewSoon()
      }
    }

    const day = dayOf(this.deps.now?.() ?? Date.now())

    // Полночь: расход дня начался заново, и показать это надо без чужих событий.
    if (this.day !== day) this.viewSoon()

    this.day = day

    this.host?.tick()
    for (const guest of this.guests.values()) guest.tick()
  }

  private guestMoved(id: string, guest: { label: string; app: string } | null) {
    const key = this.store.find(id)

    if (key) {
      this.store.note(id, {
        lastSeenAt: this.deps.now?.() ?? Date.now(),
        ...(guest && key.guest && { guest: { ...key.guest, label: guest.label } }),
      })
    }

    this.viewSoon()
  }

  /** Срок вышел: и у того, чья связь сейчас прервана, - его агент у хозяина ещё работает. */
  private expire(id: string) {
    this.agents.closeAll(id, 'expired')
    this.host?.dismiss(id, 'expired')
    if (!this.expired.has(id)) this.viewSoon()

    this.expired.add(id)
  }

  /** Агент у хозяина стучится к службе этого компьютера: только к названным и пока жив разговор. */
  private tunnelled(channel: Channel, request: unknown) {
    const target = isRecord(request) && request['kind'] === 'tunnel' ? request['target'] : null
    const session = isRecord(request) ? request['session'] : null
    const ports = typeof session === 'string' ? this.ports.get(session) : undefined
    const port = target === 'hands' || target === 'gateway' ? ports?.[target] : undefined

    if (port === undefined) channel.close({ reason: 'no-service', code: null })
    else joinLocal(channel, port)
  }

  private viewSoon() {
    this.viewTimer ??= setTimeout(() => {
      this.viewTimer = null
      this.deps.onView(this.view())
    }, VIEW_DEBOUNCE_MS)
    this.viewTimer.unref()
  }
}
