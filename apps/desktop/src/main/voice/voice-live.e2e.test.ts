import { it, expect, describe } from 'vitest'

import type { Conversation } from '@shared/conversation'
import type { VoiceCue, VoiceOutgoing } from '@shared/voice'
import { VOICE_PLAY_RATE, DEFAULT_VOICE_SETTINGS } from '@shared/voice'

import { previewVoice } from './voice-preview'
import { realTimer } from './voice-service'
import { VoiceCall } from './call/voice-call'
import { dialDeepgram } from './deepgram/deepgram-link'
import { EOT_TIMEOUT_MS } from './deepgram/flux-listen'

/**
 * Звонок на настоящем Deepgram (ADR 0104): речь Flux TTS идёт в звонок микрофоном, звонок
 * распознаёт её, шлёт в разговор, озвучивает ответ и обрывает его, когда человек перебивает.
 * Запуск: AGENTIC_WORKSTATION_VOICE_E2E=1 и DEEPGRAM_API_KEY в окружении (платно, копейки).
 */
const KEY = process.env['DEEPGRAM_API_KEY'] ?? ''
const LIVE = process.env['AGENTIC_WORKSTATION_VOICE_E2E'] === '1' && KEY !== ''

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** 24 кГц в 16 кГц: два отсчёта из трёх, усреднением - распознаванию хватает. */
const toMicRate = (pcm: Uint8Array): Uint8Array => {
  const input = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2))
  const output = new Int16Array(Math.floor((input.length * 2) / 3))

  for (let index = 0; index < output.length; index += 1) {
    const at = (index * 3) / 2
    const left = input[Math.floor(at)] ?? 0
    const right = input[Math.min(input.length - 1, Math.ceil(at))] ?? 0

    output[index] = Math.round((left + right) / 2)
  }

  return new Uint8Array(output.buffer)
}

const speech = async (text: string): Promise<Uint8Array> => {
  const pcm = await previewVoiceText(text)

  if (!pcm) throw new Error('Deepgram did not synthesize the line')

  return toMicRate(pcm)
}

/** Образец голоса с нашим текстом: тот же путь, что у «Прослушать». */
const previewVoiceText = (text: string) =>
  previewVoice({
    key: KEY,
    region: 'global',
    language: 'ru',
    voice: 'flux-olga-ru',
    speed: 1,
    dial: dialDeepgram,
    timer: realTimer,
    text,
  })

/**
 * Тишина после фразы: потолок хода Flux, когда он не уверен, что фраза кончилась, пауза после
 * последнего слова и запас на путь до Deepgram (ADR 0187).
 */
const SILENCE_MS = EOT_TIMEOUT_MS + 1500

/** Микрофон в реальном времени кадрами по 80 мс, с тишиной после. */
const talk = async (call: VoiceCall, pcm: Uint8Array, silenceMs = SILENCE_MS) => {
  const silence = new Uint8Array(Math.round((16000 * 2 * silenceMs) / 1000))
  const all = new Uint8Array(pcm.byteLength + silence.byteLength)

  all.set(pcm)

  for (let at = 0; at < all.byteLength; at += 2560) {
    call.mic(all.subarray(at, at + 2560))
    await sleep(80)
  }
}

const conversation = (status: Conversation['status']) =>
  ({ id: 'c1', status, pending: null }) as Conversation

/**
 * Звонок на живом Deepgram: что ушло в разговор, сигналы конечной точки (с временем), сколько
 * звука сыграно. Разговор, как настоящий, работает над ушедшей репликой и стоит после остановки.
 */
const liveCall = () => {
  const sent: Array<{ text: string; voice: VoiceOutgoing }> = []
  const cues: VoiceCue[] = []
  const cueTimes: Array<{ cue: VoiceCue; at: number }> = []
  const heard = { audioMs: 0, turnEnds: 0, interrupts: 0 }
  const call: VoiceCall = new VoiceCall({
    id: 'live',
    conversationId: 'c1',
    view: { provider: 'claude', origin: 'desktop', screen: null, startedAt: Date.now() },
    settings: { ...DEFAULT_VOICE_SETTINGS, enabled: true },
    key: KEY,
    // Концы ходов Flux считаются, чтобы видеть, что фразу он правда разрезал.
    dial: (url, key, handlers) =>
      dialDeepgram(url, key, {
        ...handlers,
        text: (data) => {
          if (data.includes('"EndOfTurn"')) heard.turnEnds += 1
          handlers.text(data)
        },
      }),
    timer: realTimer,
    now: Date.now,
    endpoint: {
      origin: 'desktop',
      play: (pcm) => {
        heard.audioMs += (pcm.byteLength / 2 / VOICE_PLAY_RATE) * 1000
      },
      cue: (cue) => {
        cues.push(cue)
        cueTimes.push({ cue, at: Date.now() })
      },
    },
    agent: {
      send: (text, voice) => {
        sent.push({ text, voice })
        queueMicrotask(() => call.conversation(conversation('running')))

        return Promise.resolve()
      },
      interrupt: () => {
        heard.interrupts += 1
        queueMicrotask(() => call.conversation(conversation('idle')))
      },
      notice: () => undefined,
    },
    checkKey: () => Promise.resolve('ok'),
    onView: () => undefined,
    onEnded: () => undefined,
  })

  return { call, sent, cues, cueTimes, heard }
}

const ANSWER =
  'Завтра у тебя три встречи. Первая в девять утра с командой дизайна, вторая в полдень с заказчиком, третья вечером в шесть, это созвон по планированию на следующую неделю.'

/** Агент отвечает: ответ звучит, конечная точка «проиграла» полторы секунды. */
const answering = async (call: VoiceCall, heard: { audioMs: number }) => {
  call.conversation(conversation('running'))
  call.feed({
    conversationId: 'c1',
    upserts: [
      { kind: 'assistant', id: 'a1', parentToolUseId: null, text: ANSWER, streaming: false },
    ],
  })
  await sleep(2500)
  expect(heard.audioMs).toBeGreaterThan(1000)
  call.played(0, 1500)
}

describe.runIf(LIVE)('voice call on live Deepgram', () => {
  it(
    'hears a line, speaks the answer and stops when talked over',
    { timeout: 90_000 },
    async () => {
      const { call, sent, cues, heard } = liveCall()

      call.start([])
      await sleep(1500)
      await talk(call, await speech('Посмотри, пожалуйста, какие встречи у меня завтра.'))

      expect(sent.at(-1)?.voice.lang).toBe('ru')
      expect(sent.at(-1)?.text.toLowerCase()).toContain('встречи')

      // Человек «слушает» полторы секунды ответа и перебивает.
      await answering(call, heard)
      await talk(call, await speech('Стоп, подожди, покажи только первую.'))

      expect(cues).toContainEqual({ kind: 'stopPlayback', epoch: 1 })

      await sleep(500)
      expect(sent.at(-1)?.text.toLowerCase()).toContain('первую')
      expect(sent.at(-1)?.voice.heard).toBeTruthy()

      call.end('hangup')
    },
  )

  // ADR 0187: обычная фраза поверх ответа - без слова остановки - тоже обрывает агента.
  it(
    'goes quiet within a second of a plain line over the answer and gives the line to the agent',
    { timeout: 90_000 },
    async () => {
      const { call, sent, cueTimes, heard } = liveCall()

      call.start([])
      await sleep(1500)
      await talk(call, await speech('Посмотри, какие встречи у меня завтра.'))
      await answering(call, heard)

      const line = await speech('Нет, давай лучше только про первую.')
      const spokeAt = Date.now()

      await talk(call, line)

      const quietAt = cueTimes.find(({ cue }) => cue.kind === 'stopPlayback')?.at ?? Infinity

      console.log(`voice e2e: quiet ${quietAt - spokeAt} ms after the person started talking`)
      expect(quietAt - spokeAt).toBeLessThan(1500)
      expect(heard.interrupts).toBe(1)

      await sleep(500)
      expect(sent.at(-1)?.text.toLowerCase()).toContain('первую')
      expect(sent.at(-1)?.voice.heard).toBeTruthy()

      call.end('hangup')
    },
  )

  // Владелец 2026-11-22: фраза с паузой посреди не должна теряться обрывком. С ADR 0187 Flux
  // может закрыть ход на паузе - тогда продолжение до ответа агента останавливает его и уходит той
  // же мыслью.
  it(
    'gives the agent a phrase with a pause in the middle as one thought',
    { timeout: 60_000 },
    async () => {
      const { call, sent, heard } = liveCall()
      const start = await speech('Найди эту точку на карте.')
      const rest = await speech('И построй до неё маршрут в Google Картах.')

      call.start([])
      await sleep(1500)
      await talk(call, start, 1200)
      await talk(call, rest)

      const said = sent.map((line) => line.text.toLowerCase()).join(' ')

      console.log(`voice e2e: the phrase went as ${sent.length} line(s)`)
      expect(said).toContain('точку')
      expect(said).toContain('маршрут')

      if (sent.length > 1) {
        expect(heard.interrupts).toBe(1)
        expect(sent[1]?.voice.continues).toBe(true)
      }

      call.end('hangup')
    },
  )
})
