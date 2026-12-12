import { PLAY_BYTES_PER_MS } from '../deepgram/flux-speak'
import type { VoiceEndpoint } from './voice-endpoint'

/**
 * Поток ответа к конечной точке - эпоха: звук уходит кадрами с номером, конечная точка сообщает,
 * сколько эпохи проиграно. Новая эпоха - конечная точка выкидывает непроигранное и всё, что ещё
 * летит со старой, и считает проигранное заново.
 */
export class MouthStream {
  private epoch = 0
  private frame = 0
  private sent = 0
  private played = 0

  constructor(private readonly endpoint: VoiceEndpoint) {}

  /** Сколько звука эпохи отдано конечной точке. */
  get sentMs(): number {
    return this.sent
  }

  /** До какого места эпохи конечная точка доиграла. */
  get playedMs(): number {
    return this.played
  }

  /** Кусок звука - в эпоху; сколько он длится. */
  play(pcm: Buffer): number {
    const ms = pcm.byteLength / PLAY_BYTES_PER_MS

    this.endpoint.play(pcm, this.epoch, this.frame)
    this.frame += 1
    this.sent += ms

    return ms
  }

  /** Конечная точка сообщила проигранное; отчёт о прежней эпохе - false, он уже ни о чём. */
  report(epoch: number, ms: number): boolean {
    if (epoch !== this.epoch) return false

    this.played = Math.max(this.played, ms)

    return true
  }

  /** Конечная точка молчит о проигранном (окно свёрнуто): считать отданное проигранным. */
  drain(): void {
    this.played = this.sent
  }

  /** Новая эпоха с начала: конечная точка сбрасывает всё непроигранное прежней. */
  restart(): void {
    this.epoch += 1
    this.frame = 0
    this.sent = 0
    this.played = 0
    this.endpoint.cue({ kind: 'stopPlayback', epoch: this.epoch })
  }
}
