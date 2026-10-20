import type { RemotePairingOffer, RemotePendingDevice } from '@shared/remote'

import type { PushReason } from '../bridge/conversation-diff'
import { PROTOCOL_VERSION } from '../bridge/inventory'
import { ArrivedMessages } from '../bridge/phone-commands'
import type { BridgeHost } from '../bridge/shell-bridge'
import { ShellBridge } from '../bridge/shell-bridge'
import { RemoteOutbox } from '../link/outbox'
import type { SocketLike } from '../link/relay-link'
import { RelayLink } from '../link/relay-link'
import type { RemoteStore } from '../store/remote-store'
import { agree, exportPublic, importPublic, resumeSession, generateKeyPair } from '../wire/crypto'
import { DeviceSessions } from '../wire/device-sessions'
import type { Envelope } from '../wire/frame'
import {
  buildFrame,
  FRAME_PUSH,
  FRAME_SEALED,
  decodeAddress,
  encodeAddress,
  FRAME_CONTROL,
} from '../wire/frame'
import { RemoteLimits } from './limits'
import { PairingDesk } from './pairing'
import { RemoteParts, mayArriveInParts } from './parts'

type Payload = Record<string, unknown>

/** Устройство «на линии», если говорило недавно: дольше телефонного стука. */
export const AWAKE_MS = 45_000

/** Как часто устройству говорят «твои ключи не наши». */
const RESYNC_INTERVAL_MS = 5_000

/** Что агенту нужно снаружи: хранилище, разговоры и сокет. */
export type AgentCore = {
  store: RemoteStore
  conversations: BridgeHost
  createSocket: (url: string) => SocketLike
  relayUrl: () => string
  /** Как IDE зовёт себя в списке телефона: «Amazing IDE on max-mbp». */
  label: () => string
  /** Экрану - перемены: линия, пара, устройства. */
  onView: () => void
  /** Человек привязал телефон - в статистику (ачивка Remote), как notePaired в ACC. */
  onPaired?: () => void
}

/** Что агент передаёт слою выше: просьбы телефона, лента, факты, пуши. */
export type AgentHandlers = {
  handle: (deviceId: string, payload: Payload) => void
  conversation: (conversationId: string, messages: string[]) => void
  inventoryChanged: () => void
  push: (conversationId: string, reason: PushReason, target: string) => void
  /** Ключи устройства начались заново: всё, что ему слали, не считается полученным. */
  startedAgain: (deviceId: string) => void
  forgotten: (deviceId: string) => void
}

/**
 * Эта IDE снаружи (RemoteAgent в ACC): одна линия до релея, пары, рукопожатия,
 * печать. Что пришло от спаренного устройства и открылось, - наверх (handlers.handle);
 * от незнакомца читается только просьба о паре или о новых ключах.
 */
export class RemoteAgent {
  readonly outbox = new RemoteOutbox()
  readonly sessions = new DeviceSessions()
  readonly pairing = new PairingDesk()
  readonly limits = new RemoteLimits()
  readonly arrived = new ArrivedMessages()
  readonly bridge: ShellBridge
  private readonly parts = new RemoteParts()
  private readonly lastHeard = new Map<string, number>()
  private readonly resyncAsked = new Map<string, number>()
  /** Рукопожатие каждого устройства: тот же повтор получает тот же ответ, ключи не расходятся. */
  private readonly handshakes = new Map<string, { devicePub: string; agentPub: string }>()
  private link: RelayLink | null = null

  constructor(
    private readonly core: AgentCore,
    private readonly handlers: AgentHandlers,
  ) {
    this.bridge = new ShellBridge(core.conversations, {
      deliver: (conversationId, messages) => handlers.conversation(conversationId, messages),
      inventoryChanged: () => handlers.inventoryChanged(),
      push: (conversationId, reason, target) => handlers.push(conversationId, reason, target),
    })
  }

  get linkState() {
    return this.link?.state ?? 'idle'
  }

  get address(): Buffer {
    return decodeAddress(this.core.store.agentId())
  }

  start(): void {
    if (this.link) return

    this.link = new RelayLink({
      address: this.address,
      relayUrl: this.core.relayUrl(),
      outbox: this.outbox,
      onFrame: (envelope) => this.receive(envelope),
      onState: () => this.core.onView(),
      createSocket: this.core.createSocket,
    })
    this.link.start()
  }

  stop(): void {
    this.link?.stop()
    this.link = null
    this.outbox.clear()
    this.pairing.cancel()
  }

  /** Сердцебиение и слив очереди - из одного места. */
  beat(): void {
    this.link?.checkAlive()
    this.flush()
  }

  flush(): void {
    this.link?.flush((deviceId) => this.resyncFrame(deviceId))
  }

  /** Устройства на линии: ключи есть и слово от них было недавно. */
  onTheLine(): Set<string> {
    const now = Date.now()

    return new Set(
      this.sessions.openDevices().filter((id) => now - (this.lastHeard.get(id) ?? 0) < AWAKE_MS),
    )
  }

  isAwake(deviceId: string): boolean {
    return Date.now() - (this.lastHeard.get(deviceId) ?? 0) < AWAKE_MS
  }

  /** Запечатать устройству и в очередь; ключей нет - отбросить, сказать некому. */
  queue(deviceId: string, body: Uint8Array, type = FRAME_SEALED): boolean {
    const sealed = this.sessions.seal(deviceId, decodeAddress(deviceId), this.address, body, type)

    if (!sealed) return false

    if (type === FRAME_PUSH) this.outbox.offerUrgent(deviceId, sealed)
    else this.outbox.offer(deviceId, sealed)

    return true
  }

  /** Запечатанный ответ вне конверта проекта (inventory, projectOpened, revoked). */
  reply(deviceId: string, body: Payload): void {
    if (this.queue(deviceId, Buffer.from(JSON.stringify({ p: PROTOCOL_VERSION, ...body }), 'utf8')))
      this.flush()
  }

  /** Предложить пару: код на экране три минуты и на одно устройство. */
  startPairing(): RemotePairingOffer {
    const { store } = this.core
    const offer = this.pairing.start(this.core.relayUrl(), store.agentId(), store.identity())

    this.core.onView()

    return offer
  }

  pendingPairing(): RemotePendingDevice | null {
    return this.pairing.pending()
  }

  /** Человек сказал «да»: только теперь устройство узнаёт ключ IDE и может что-то открыть. */
  approvePairing(): void {
    const pending = this.pairing.approve()

    if (!pending) return this.core.onView()

    const now = Date.now()
    const { store } = this.core

    this.sessions.open(pending.deviceId, pending.keys)
    store.remember(
      {
        id: pending.deviceId,
        label: pending.label,
        fingerprint: pending.fingerprint,
        pairedAt: now,
        lastSeenAt: now,
      },
      pending.keys.auth,
    )
    this.sendPlain(pending.address, {
      k: 'pairAck',
      agentId: store.agentId(),
      label: this.core.label(),
      staticPub: exportPublic(store.identity().publicKey),
      ephemeralPub: pending.agentEphemeralPub,
      proof: pending.proof.toString('base64'),
    })
    this.core.onPaired?.()
    this.core.onView()
  }

  refusePairing(): void {
    this.pairing.cancel()
    this.core.onView()
  }

  /**
   * Отпустить устройство. Само отпускание - удаление секрета: кадры перестают
   * открываться и при выключенном телефоне. Сверху - запечатанное «тебя отпустили»
   * тому, кто на линии, и надгробие для того, кто вернётся позже.
   */
  revoke(deviceId: string): void {
    this.reply(deviceId, { k: 'revoked' })
    this.sessions.close(deviceId)
    this.core.store.revoke(deviceId)

    for (const map of [this.lastHeard, this.resyncAsked, this.handshakes]) map.delete(deviceId)

    this.limits.forget(deviceId)
    this.parts.forget(deviceId)
    this.outbox.forget(deviceId)
    this.handlers.forgotten(deviceId)
    this.core.onView()
  }

  private receive(envelope: Envelope) {
    // Слово самого релея - совет переспросить, не содержимое: телефон переспросит сам.
    if (envelope.type === FRAME_CONTROL) return

    const deviceId = encodeAddress(envelope.from)

    if (!this.sessions.isOpen(deviceId)) {
      const opening = parse(envelope.body)

      if (opening?.['k'] === 'pairInit') return this.pairInit(envelope.from, deviceId, opening)
      if (opening?.['k'] === 'sessionInit') return this.sessionInit(envelope.from, opening)

      // Спаренный телефон стучит ключами, которых IDE после перезапуска не помнит: сказать
      // «начни заново» сразу, а не ждать, пока он сам решит, что линия мертва (минута с лишним).
      if (!opening && this.core.store.deviceSecret(deviceId))
        this.askForNewSession(envelope.from, deviceId)

      return
    }

    const opened = this.sessions.openFrame(deviceId, envelope)

    if (opened.kind === 'replayed') return

    if (opened.kind === 'unreadable') {
      // Не открылось: обычно отозванное или подменённое - но так выглядит и переподключение.
      const reopening = parse(envelope.body)

      if (reopening?.['k'] === 'sessionInit') return this.sessionInit(envelope.from, reopening)

      return this.askForNewSession(envelope.from, deviceId)
    }

    this.lastHeard.set(deviceId, Date.now())

    if (opened.first) this.handlers.startedAgain(deviceId)

    if (!this.limits.allowBytes(deviceId, opened.bytes.length)) {
      return console.warn('[remote] устройство шлёт больше своей доли - кадр отброшен')
    }

    const payload = parse(opened.bytes)

    if (payload?.['k'] === 'part') return this.part(deviceId, payload)
    if (payload) this.handlers.handle(deviceId, payload)
  }

  private part(deviceId: string, payload: Payload) {
    const outcome = this.parts.take(deviceId, payload)

    if (outcome.kind === 'refused')
      return console.warn('[remote] часть сообщения отклонена:', outcome.why)
    if (outcome.kind === 'waiting') return

    const whole = parse(Buffer.from(outcome.text, 'utf8'))

    if (!whole || !mayArriveInParts(whole))
      return console.warn('[remote] частями пришло не сообщение')

    this.handlers.handle(deviceId, whole)
  }

  /**
   * Спаренное устройство вернулось: свежие эфемерные ключи, за которые ручается долгий.
   * Кто это - по адресу соединения (релей не даст выдать себя за другой адрес), а не по полю.
   */
  private sessionInit(address: Buffer, payload: Payload) {
    const deviceId = encodeAddress(address)
    const devicePub = typeof payload['ephemeralPub'] === 'string' ? payload['ephemeralPub'] : ''
    const { store } = this.core
    const auth = devicePub ? store.deviceSecret(deviceId) : null

    if (!devicePub) return

    if (!auth) {
      // Отпущенному - сказать; незнакомцу - молчать: ответ подтвердил бы, что здесь кто-то есть.
      if (store.wasRevoked(deviceId) && this.limits.allow(deviceId, 'revoked'))
        this.sendPlain(address, { k: 'revoked' })

      return
    }

    const repeated = this.handshakes.get(deviceId)

    // Копия уже отвеченной просьбы (лежала в буфере релея) - тот же ответ, ключи не расходятся.
    if (repeated?.devicePub === devicePub && this.sessions.isOpen(deviceId)) {
      return this.sendPlain(address, {
        k: 'sessionAck',
        ephemeralPub: repeated.agentPub,
        for: devicePub,
      })
    }

    const deviceKey = importPublic(devicePub)

    if (!deviceKey || !this.limits.allow(deviceId, 'sessionInit')) return

    const ephemeral = generateKeyPair()
    const agentPub = exportPublic(ephemeral.publicKey)
    const keys = resumeSession({
      auth,
      ephemeralSecret: agree(ephemeral.privateKey, deviceKey),
      agentId: store.agentId(),
      deviceId,
      agentEphemeralPub: agentPub,
      deviceEphemeralPub: devicePub,
    })

    // Предложены, а не поставлены: живые ключи работают, пока устройство не докажет новые.
    this.sessions.offer(deviceId, keys)
    this.handshakes.set(deviceId, { devicePub, agentPub })
    this.sendPlain(address, { k: 'sessionAck', ephemeralPub: agentPub, for: devicePub })
    store.touch(deviceId, Date.now())
    this.core.onView()
  }

  private pairInit(address: Buffer, deviceId: string, payload: Payload) {
    const field = (name: string) => (typeof payload[name] === 'string' ? payload[name] : '')
    const taken = this.pairing.take(
      {
        deviceId,
        address,
        label: field('label'),
        staticPub: field('staticPub'),
        ephemeralPub: field('ephemeralPub'),
        proof: field('proof'),
      },
      this.core.store.agentId(),
      this.core.store.identity(),
    )

    if (taken) this.core.onView()
  }

  /** «Твои ключи не наши - предложи новые»: открыто, с ограничением частоты. */
  private askForNewSession(address: Buffer, deviceId: string) {
    const now = Date.now()

    if (now - (this.resyncAsked.get(deviceId) ?? 0) < RESYNC_INTERVAL_MS) return

    this.resyncAsked.set(deviceId, now)
    this.sendPlain(address, { k: 'sessionStale' })
  }

  /** Открытый кадр: только рукопожатие - ключа ещё нет, этот кадр его и даёт. */
  private sendPlain(address: Buffer, body: Payload) {
    const json = Buffer.from(JSON.stringify({ p: PROTOCOL_VERSION, ...body }), 'utf8')

    this.outbox.offer(
      encodeAddress(address),
      buildFrame(FRAME_SEALED, address, this.address, 0n, json),
    )
    this.flush()
  }

  /** Очередь устройства обвалилась: «переспроси со своего номера», запечатанное ему. */
  private resyncFrame(deviceId: string): Buffer | null {
    this.handlers.startedAgain(deviceId)

    const body = Buffer.from(`{"p":${PROTOCOL_VERSION},"k":"resync"}`, 'utf8')

    return this.sessions.seal(deviceId, decodeAddress(deviceId), this.address, body)
  }
}

const parse = (bytes: Uint8Array): Payload | null => {
  try {
    const value: unknown = JSON.parse(Buffer.from(bytes).toString('utf8'))

    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Payload)
      : null
  } catch {
    return null
  }
}
