import type { VoiceRegion } from '@shared/voice'

import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { SpeakEvent } from '../deepgram/flux-speak'
import { FluxSpeak } from '../deepgram/flux-speak'
import type { Timer } from './utterances'

export type MouthSpeakersOptions = {
  key: string
  region: VoiceRegion
  speed: number
  dial: DeepgramDial
  timer: Timer
  /** Событие синтеза - только от текущего синтеза своего голоса. */
  onEvent: (voice: string, speaker: FluxSpeak, event: SpeakEvent) => void
}

/**
 * Синтез рта звонка по голосам: одно соединение Flux TTS на голос, открывается на первой фразе.
 * Закрытый синтез (пауза, перебивание, обрыв) забывается сразу: его опоздавшие события - уже не
 * звук ответов рта, и рту они не приходят.
 */
export class MouthSpeakers {
  private readonly speakers = new Map<string, FluxSpeak>()
  private speed: number

  constructor(private readonly options: MouthSpeakersOptions) {
    this.speed = options.speed
  }

  /** Синтез этого голоса; ещё нет - открыть. */
  of(voice: string): FluxSpeak {
    const known = this.speakers.get(voice)

    if (known) return known

    const { key, region, dial, timer, onEvent } = this.options
    const speaker: FluxSpeak = new FluxSpeak({
      key,
      region,
      voice,
      speed: this.speed,
      dial,
      timer,
      onEvent: (event) => {
        if (this.speakers.get(voice) === speaker) onEvent(voice, speaker, event)
      },
    })

    this.speakers.set(voice, speaker)

    return speaker
  }

  /** Синтез голоса, если он открыт. */
  get(voice: string): FluxSpeak | undefined {
    return this.speakers.get(voice)
  }

  /** Все открытые синтезы с их голосами. */
  entries(): [string, FluxSpeak][] {
    return [...this.speakers]
  }

  setSpeed(speed: number): void {
    this.speed = speed

    for (const speaker of this.speakers.values()) speaker.setSpeed(speed)
  }

  /** Закрыть синтез голоса и забыть его: следующая фраза откроет новый. */
  close(voice: string): void {
    this.speakers.get(voice)?.stop()
    this.speakers.delete(voice)
  }

  /** Синтез голоса оборвался сам: забыть его, закрывать нечего. */
  forget(voice: string): void {
    this.speakers.delete(voice)
  }

  closeAll(): void {
    for (const speaker of this.speakers.values()) speaker.stop()

    this.speakers.clear()
  }
}
