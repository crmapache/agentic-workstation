import type { VoiceRegion, VoiceLanguage, VoiceLanguageMode } from '@shared/voice'
import { VOICE_MIC_RATE } from '@shared/voice'

import type { Timer } from '../call/utterances'
import type { DeepgramDial, DeepgramLink } from './deepgram-link'
import { deepgramHost } from './deepgram-link'
import type { FluxTurn } from './flux-turn'
import { parseFluxTurn } from './flux-turn'

/** Паузы переподключения к Flux (spec, «Состояния, ошибки»): четвёртый отказ - конец. */
const RETRY_MS = [500, 1000, 2000, 4000] as const
/** Сколько микрофона копится, пока соединения нет: 5 с PCM16 16 кГц. */
const BUFFER_BYTES = VOICE_MIC_RATE * 2 * 5

/**
 * Уверенность Flux, что человек договорил, с которой он закрывает ход (ADR 0187, по умолчанию 0,7).
 * Выше - реже рвёт фразу на паузе посреди мысли и чуть позже закрывает законченную (замер
 * `bench/turn-end`).
 */
const EOT_THRESHOLD = 0.8

/**
 * Ход закрывается не позже стольких миллисекунд тишины, даже если Flux не уверен, что человек
 * договорил (ADR 0187, по умолчанию 5 с): человек задумался посреди фразы - реплика уходит, а
 * продолжение до ответа агента звонок дошлёт той же мыслью.
 */
export const EOT_TIMEOUT_MS = 2000

/** Распознавание оборвалось и переподключается, вернулось или не вернулось совсем. */
export type ListenTrouble = 'reconnecting' | 'restored' | 'failed'

export type FluxListenOptions = {
  key: string
  region: VoiceRegion
  mode: VoiceLanguageMode
  /** Ожидаемые языки мультирежима; пусто - автоопределение без подсказок. */
  hints: readonly VoiceLanguage[]
  dial: DeepgramDial
  timer: Timer
  onTurn: (turn: FluxTurn) => void
  onTrouble: (trouble: ListenTrouble) => void
}

/**
 * Подсказки языка Flux: у мультирежима - языки человека, у выбранного языка - он первым и языки
 * человека за ним (ADR 0151). С одной подсказкой Flux русскую речь в испанском звонке не слышит
 * вовсе: «Стой, стой, слушай меня» - ни одного хода (замер `bench/barge-in-language`), и человек
 * не мог перебить ИИ на своём языке. Испанская речь с русской подсказкой распознаётся так же.
 */
export const hintsOf = (
  mode: VoiceLanguageMode,
  hints: readonly VoiceLanguage[],
): readonly VoiceLanguage[] =>
  mode === 'multi' ? hints : [mode, ...hints.filter((hint) => hint !== mode)]

/**
 * Адрес Flux STT: всегда `flux-general-multi` с подсказками языка (hintsOf). Звук - linear16
 * 16 кГц без перекодирования. Конец хода - по смыслу (EOT_THRESHOLD), а на неуверенном конце фразы
 * - не позже EOT_TIMEOUT_MS тишины, а не через 5 с по умолчанию.
 */
export const listenUrl = (
  region: VoiceRegion,
  mode: VoiceLanguageMode,
  hints: readonly VoiceLanguage[],
): string => {
  const params = new URLSearchParams({
    model: 'flux-general-multi',
    encoding: 'linear16',
    sample_rate: String(VOICE_MIC_RATE),
    eot_threshold: String(EOT_THRESHOLD),
    eot_timeout_ms: String(EOT_TIMEOUT_MS),
  })

  for (const hint of hintsOf(mode, hints)) params.append('language_hint', hint)

  return `wss://${deepgramHost(region)}/v2/listen?${params.toString()}`
}

/**
 * Поток микрофона в Flux STT и ходы обратно. Соединение оборвалось - переподключается с
 * паузами, а микрофон за это время копится (до 5 с) и уходит следом: человек не повторяет.
 */
export class FluxListen {
  private link: DeepgramLink | null = null
  private isOpen = false
  private stopped = false
  private attempt = 0
  private buffer: Uint8Array[] = []
  private buffered = 0
  private cancelRetry: (() => void) | null = null

  constructor(private readonly options: FluxListenOptions) {}

  start(): void {
    this.connect()
  }

  send(pcm: Uint8Array): void {
    if (this.stopped) return
    if (this.isOpen && this.link) {
      this.link.send(pcm)

      return
    }

    this.buffer.push(pcm)
    this.buffered += pcm.byteLength

    while (this.buffered > BUFFER_BYTES) {
      const oldest = this.buffer.shift()

      if (!oldest) break
      this.buffered -= oldest.byteLength
    }
  }

  /** Новые ожидаемые языки посреди звонка (Configure). */
  configure(hints: readonly VoiceLanguage[]): void {
    if (this.options.mode !== 'multi' || !this.isOpen) return

    this.link?.send(JSON.stringify({ type: 'Configure', language_hints: hints }))
  }

  stop(): void {
    if (this.stopped) return

    this.stopped = true
    this.cancelRetry?.()
    this.cancelRetry = null
    if (this.isOpen) this.link?.send(JSON.stringify({ type: 'CloseStream' }))
    this.link?.close()
    this.link = null
  }

  private connect(): void {
    const { key, region, mode, hints, dial } = this.options

    this.link = dial(listenUrl(region, mode, hints), key, {
      open: () => this.opened(),
      text: (data) => this.message(data),
      audio: () => undefined,
      close: () => this.closed(),
    })
  }

  private opened(): void {
    const restored = this.attempt > 0

    this.isOpen = true
    this.attempt = 0

    for (const pcm of this.buffer) this.link?.send(pcm)

    this.buffer = []
    this.buffered = 0
    if (restored) this.options.onTrouble('restored')
  }

  private message(data: string): void {
    let message: unknown

    try {
      message = JSON.parse(data)
    } catch {
      return
    }

    const turn = parseFluxTurn(message)

    if (turn) this.options.onTurn(turn)
    else if (isError(message)) console.warn('Voice: Flux STT error', message)
  }

  private closed(): void {
    this.isOpen = false
    this.link = null

    if (this.stopped) return

    const wait = RETRY_MS[this.attempt]

    if (wait === undefined) {
      this.stopped = true
      this.options.onTrouble('failed')

      return
    }

    if (this.attempt === 0) this.options.onTrouble('reconnecting')

    this.attempt += 1
    this.cancelRetry = this.options.timer(() => {
      this.cancelRetry = null
      this.connect()
    }, wait)
  }
}

const isError = (message: unknown): boolean =>
  typeof message === 'object' &&
  message !== null &&
  (message as Record<string, unknown>)['type'] === 'Error'
