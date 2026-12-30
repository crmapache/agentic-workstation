import { packPicture } from '@agentic-workstation/live-view/picture-bytes'
import type { LiveView, LivePicture } from '@agentic-workstation/live-view/view'
import type { LiveMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type { LivePhoneMessage } from '@agentic-workstation/remote-protocol/phone-messages'
import { PROTOCOL_VERSION } from '@agentic-workstation/remote-protocol/phone-messages'
import {
  MAX_PICTURE_BYTES,
  encodePictureFrame,
} from '@agentic-workstation/remote-protocol/picture-frame'

import type { LiveDesk } from '../../live-view/live-desk'
import type { LiveTimer } from '../../live-view/live-view.types'
import { liveTimer } from '../../live-view/live-view.types'
import { ShotBudget } from '../../live-view/shot-budget'

/** Кадров в пути, на которые телефон ещё не ответил: больше - и картинка отстаёт от дела. */
const IN_FLIGHT = 2

/** Телефон не ответил на кадры так долго - они потерялись (сменилась сеть), пробуем снова. */
const LOST_MS = 4_000

/** Первый кадр работающего источника приходит за десятые доли секунды: дольше - показывать нечего. */
const SILENCE_MS = 1_000

/** Темп кадров телефону: движение - плавно, вечная анимация на странице - три кадра в секунду. */
const PACE = { burst: 24, perSecond: 3, fastGapMs: 130 }

/** Ширина, с которой кадр просят у источника: чётко на экране телефона и легко в сети. */
const WIDTH = 900

export type PhoneLiveDeps = {
  live: Pick<LiveDesk, 'watch'>
  /** Ужать кадр под телефон: источник снимает крупнее, когда смотрит ещё и окно IDE. */
  shrink: (jpeg: Uint8Array) => Uint8Array
  /** Можно ли телефону этот разговор: только открытых проектов. */
  canWatch: (conversationId: string) => boolean
  awake: (deviceId: string) => boolean
  send: (deviceId: string, message: LiveMessage) => void
  /** Кадр телефону сразу, без очереди: опоздавший не нужен. Не ушёл - false. */
  stream: (deviceId: string, body: Uint8Array) => boolean
  /** Спрятать папки машины в заголовке страницы. */
  redact: (text: string) => string
  timer?: LiveTimer
  now?: () => number
}

/** Один телефон смотрит один разговор. */
class PhoneWatch {
  private pending: LivePicture | null = null
  private sent = 0
  private seen = 0
  private sentAt = 0
  private hasSpoken = false
  private readonly cancelSilence: () => void
  private cancel: (() => void) | null = null
  private readonly budget: ShotBudget
  private readonly release: () => void
  private readonly now: () => number
  private readonly timer: LiveTimer

  constructor(
    private readonly deps: PhoneLiveDeps,
    private readonly deviceId: string,
    conversationId: string,
    private readonly hasPictures: boolean,
  ) {
    this.now = deps.now ?? Date.now
    this.timer = deps.timer ?? liveTimer
    this.budget = new ShotBudget(PACE, this.now)
    this.release = deps.live.watch(conversationId, {
      wish: { width: WIDTH, gapMs: () => (hasPictures ? this.budget.gapMs() : 2_000) },
      view: (view) => this.say(conversationId, view),
      picture: (picture) => this.take(picture),
    })
    // Показывать нечего - сказать и это: телефон, вернувшись к чату, держит прежний кадр до ответа.
    this.cancelSilence = this.timer(() => {
      if (!this.hasSpoken) this.say(conversationId, null)
    }, SILENCE_MS)
  }

  shown(n: number): void {
    this.seen = Math.max(this.seen, Math.min(n, this.sent))
    this.pump()
  }

  close(): void {
    this.cancel?.()
    this.cancelSilence()
    this.release()
  }

  private say(conversationId: string, view: LiveView | null): void {
    this.hasSpoken = true
    this.deps.send(this.deviceId, {
      p: PROTOCOL_VERSION,
      k: 'live',
      conversationId,
      view: view && { ...view, title: this.deps.redact(view.title) },
    })
  }

  private take(picture: LivePicture): void {
    if (!this.hasPictures) return

    // Не ушедшее заменяется свежим: стрелка сдвинулась - картинка под ней та же.
    this.pending = { jpeg: picture.jpeg ?? this.pending?.jpeg ?? null, pointer: picture.pointer }
    this.pump()
  }

  private pump(): void {
    if (!this.pending || this.cancel) return

    const isStuck = this.sent - this.seen >= IN_FLIGHT
    // Ответов нет - ждём их, но не вечно: потерянный кадр не должен остановить картинку насовсем.
    const wait = isStuck ? this.sentAt + LOST_MS - this.now() : this.budget.wait()

    if (wait > 0) {
      this.cancel = this.timer(() => {
        this.cancel = null
        this.pump()
      }, wait)

      return
    }

    const { jpeg, pointer } = this.pending

    this.pending = null
    this.give({ jpeg: jpeg && this.deps.shrink(jpeg), pointer })
  }

  private give(picture: LivePicture): void {
    if (!this.deps.awake(this.deviceId)) return

    const packed = packPicture(picture)

    if (packed.length > MAX_PICTURE_BYTES) return

    this.budget.take()
    this.sentAt = this.now()
    this.sent += 1
    this.deps.stream(this.deviceId, encodePictureFrame({ n: this.sent, picture: packed }))
  }
}

/**
 * Живая картинка телефону (ADR 0310): тот же LiveDesk, что у окна, свой темп под сеть. Следующий кадр
 * уходит, когда телефон показал прошлые: на слабой сети кадров меньше, а не опоздание больше. Смотрит
 * телефон один разговор, новая просьба заменяет прежнюю; замолчал - кадров нет.
 */
export class PhoneLiveDesk {
  private readonly watches = new Map<string, PhoneWatch>()

  constructor(private readonly deps: PhoneLiveDeps) {}

  message(deviceId: string, message: LivePhoneMessage): void {
    if (message.act === 'seen') return this.watches.get(deviceId)?.shown(message.n)

    const before = this.watches.get(deviceId)

    this.watches.delete(deviceId)

    if (message.act === 'watch' && this.deps.canWatch(message.conversationId)) {
      const { conversationId, pictures } = message

      this.watches.set(deviceId, new PhoneWatch(this.deps, deviceId, conversationId, pictures))
    }

    // Прежняя - после новой: свернул и раскрыл окошко, а трансляция не гасла.
    before?.close()
  }

  forget(deviceId: string): void {
    this.watches.get(deviceId)?.close()
    this.watches.delete(deviceId)
  }

  /** Телефоны, которые замолчали (экран погас, вышли из сети): смотреть за них некому. */
  sweep(): void {
    for (const deviceId of [...this.watches.keys()]) {
      if (!this.deps.awake(deviceId)) this.forget(deviceId)
    }
  }

  stop(): void {
    for (const deviceId of [...this.watches.keys()]) this.forget(deviceId)
  }
}
