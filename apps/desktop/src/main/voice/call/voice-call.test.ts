import { it, vi, expect, describe } from 'vitest'

import type { Conversation } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type {
  VoiceCue,
  VoiceScreen,
  VoiceCallEnd,
  VoiceOutgoing,
  VoiceSettings,
} from '@shared/voice'
import { DEFAULT_VOICE_SETTINGS } from '@shared/voice'

import type { DeepgramDial, DeepgramHandlers } from '../deepgram/deepgram-link'
import { PLAY_BYTES_PER_MS } from '../deepgram/flux-speak'
import { SILENCE_MS, AFTER_SHOW_MS } from './call-alarms'
import type { SpokenAnswer } from './call-mouth'
import { PAUSE_MS } from './utterances'
import type { Utterance } from './utterances'
import { VoiceCall } from './voice-call'

type Socket = { url: string; handlers: DeepgramHandlers; sent: Array<string | Uint8Array> }

const harness = (
  screen: VoiceScreen | null = null,
  intercept?: (utterance: Utterance) => boolean,
  drawn?: () => number,
  settings: Partial<VoiceSettings> = {},
) => {
  const sockets: Socket[] = []
  const dial: DeepgramDial = (url, _key, handlers) => {
    const socket: Socket = { url, handlers, sent: [] }

    sockets.push(socket)
    queueMicrotask(() => handlers.open())

    return { send: (data) => socket.sent.push(data), close: () => undefined }
  }
  const timers: Array<{ run: () => void; ms: number }> = []
  const cues: VoiceCue[] = []
  const played: Array<{ epoch: number; frame: number }> = []
  const sent: Array<{ text: string; voice: VoiceOutgoing }> = []
  const ended: VoiceCallEnd[] = []
  const interrupt = vi.fn()
  const notices: Array<{ code: string; detail: string }> = []
  const checkKey = vi.fn(() => Promise.resolve('ok' as const))
  const spoken: SpokenAnswer[] = []
  const call = new VoiceCall({
    id: 'call',
    conversationId: 'c1',
    view: { provider: 'claude', origin: 'desktop', screen, startedAt: 0 },
    settings: { ...DEFAULT_VOICE_SETTINGS, enabled: true, ...settings },
    key: 'k',
    dial,
    timer: (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => timers.splice(timers.indexOf(entry), 1)
    },
    now: () => 0,
    endpoint: {
      origin: 'desktop',
      play: (_pcm, epoch, frame) => played.push({ epoch, frame }),
      cue: (cue) => cues.push(cue),
    },
    agent: {
      send: (text, voice) => {
        sent.push({ text, voice })

        return Promise.resolve()
      },
      interrupt,
      notice: (code, detail) => notices.push({ code, detail }),
    },
    checkKey,
    onView: () => undefined,
    onEnded: (reason) => ended.push(reason),
    onSpoken: (answer) => spoken.push(answer),
    show:
      intercept || drawn
        ? { intercept: intercept ?? (() => false), drawn: drawn ?? (() => 0) }
        : undefined,
  })

  const listen = () => sockets.filter((socket) => socket.url.includes('/v2/listen')).at(-1)
  const speak = () => sockets.filter((socket) => socket.url.includes('/v2/speak')).at(-1)
  const speakers = () => sockets.filter((socket) => socket.url.includes('/v2/speak'))
  const says = (socket: Socket | undefined) =>
    (socket?.sent ?? [])
      .filter((data) => typeof data === 'string')
      .map((data) => JSON.parse(data) as { type: string; text?: string })
  const turn = (event: string, transcript: string, languages = ['ru']) =>
    listen()?.handlers.text(
      JSON.stringify({
        type: 'TurnInfo',
        event,
        turn_index: 0,
        transcript,
        words: transcript.split(' ').map((word) => ({ word, confidence: 0.95 })),
        languages,
      }),
    )
  const state = (status: Conversation['status'], pending: Conversation['pending'] = null) =>
    call.conversation({ id: 'c1', status, pending } as Conversation)
  const answer = (text: string, streaming: boolean, id = 'a1'): FeedPatch => ({
    conversationId: 'c1',
    upserts: [{ kind: 'assistant', id, parentToolUseId: null, text, streaming }],
  })
  const lastState = () => cues.filter((cue) => cue.kind === 'state').at(-1)
  /** Человек замолчал дольше паузы: реплика, что её ждала, уходит в чат. */
  const pause = () => timers.find((timer) => timer.ms === PAUSE_MS)?.run()

  return {
    call,
    sockets,
    timers,
    cues,
    played,
    sent,
    spoken,
    speakers,
    ended,
    interrupt,
    notices,
    checkKey,
    listen,
    speak,
    says,
    turn,
    state,
    answer,
    lastState,
    pause,
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('VoiceCall', () => {
  it('sends a spoken line with its language and speaks the answer back', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Посмотри встречи на завтра')
    expect(h.sent).toEqual([])
    h.pause()
    expect(h.sent).toEqual([
      { text: 'Посмотри встречи на завтра', voice: { lang: 'ru', heard: null } },
    ])

    h.state('running')
    h.call.feed(h.answer('Сейчас посмотрю. Минуту', true))
    expect(h.speak()?.url).toContain('model=flux-olga-ru')
    expect(h.says(h.speak())).toEqual([{ type: 'Speak', text: 'Сейчас посмотрю. ' }])

    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 500))
    expect(h.played).toEqual([{ epoch: 0, frame: 0 }])
    expect(h.lastState()).toMatchObject({ call: { state: 'speaking' } })

    h.call.feed(h.answer('Сейчас посмотрю. Минуту', false))
    h.state('idle')
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 500)
    expect(h.lastState()).toMatchObject({ call: { state: 'listening' } })
  })

  it('stops the answer when the person talks over it and tells the model what they heard', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('У тебя три встречи. Первая в девять. ', true))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.call.played(0, 800)

    // «Угу» - ещё не перебивание: ответ только приглушается.
    h.turn('StartOfTurn', 'угу')
    expect(h.cues).toContainEqual({ kind: 'duck', level: 0.2 })
    expect(h.says(h.speak()).some((message) => message.type === 'Interrupt')).toBe(false)
    h.turn('Update', 'угу нет подожди')

    // «Подожди» останавливает работу сразу, не дожидаясь конца реплики и паузы после неё.
    expect(h.interrupt).toHaveBeenCalled()
    expect(h.says(h.speak()).at(-1)).toEqual({
      type: 'Interrupt',
      playback_offset: { type: 'time_ms', value: 800 },
    })
    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 1 })

    h.speak()?.handlers.text(
      JSON.stringify({
        type: 'SpeechInterrupted',
        audio_played_ms: 800,
        text_spoken: 'У тебя три',
      }),
    )
    h.turn('EndOfTurn', 'угу нет подожди покажи только первую')
    h.pause()
    expect(h.sent).toEqual([])

    h.state('idle')
    expect(h.sent).toEqual([
      {
        text: 'угу нет подожди покажи только первую',
        voice: { lang: 'ru', heard: 'У тебя три' },
      },
    ])
    expect(h.notices).toContainEqual({ code: 'voice-heard', detail: 'У тебя три' })
  })

  it('does not take its own echo for the person cutting in', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Сейчас посмотрю твой календарь. ', true))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 1000))
    h.turn('StartOfTurn', 'твой календарь')
    h.turn('EndOfTurn', 'твой календарь')

    expect(h.says(h.speak()).some((message) => message.type === 'Interrupt')).toBe(false)
    expect(h.sent).toEqual([])
  })

  /** Показ Walkthrough: фразы подсветок уходят в синтез пачкой, звучит первая. */
  const showPhrases = async (h: ReturnType<typeof harness>) => {
    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.say('Это задача восемнадцать пятьсот три в проекте Huron.')
    h.call.show.say('Вот весь конвейер. Договоры режет парсер.')
    h.call.show.say('Моя задача на входе в модель. Нужно было поменять куски.')
    h.call.show.say('Доменов пятнадцать. Модель вызывается отдельно.')
    await settle()
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 1000))
  }
  const interrupted = (h: ReturnType<typeof harness>) =>
    h.says(h.speak()).some((message) => message.type === 'Interrupt')

  // Колонки: звучащая фраза показа старше последних, ушедших в синтез, - и всё равно своя.
  it('knows its own voice in a show phrase while later ones wait their turn', async () => {
    const h = harness()

    await showPhrases(h)
    h.turn('StartOfTurn', 'задача восемнадцать пятьсот три')
    h.turn('EndOfTurn', 'задача восемнадцать пятьсот три')

    expect(interrupted(h)).toBe(false)
    expect(h.sent).toEqual([])
  })

  it('hears the person in words that are still waiting their turn to sound', async () => {
    const h = harness()

    await showPhrases(h)
    h.turn('StartOfTurn', 'модель вызывается отдельно')

    expect(interrupted(h)).toBe(true)
  })

  it('knows its own voice that runs from one show phrase into the next', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.say('Это задача восемнадцать пятьсот три.')
    h.call.show.say('Вот весь конвейер.')
    await settle()
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 1000))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 1000))
    h.call.played(0, 1200)
    h.turn('StartOfTurn', 'пятьсот три вот весь конвейер')

    expect(interrupted(h)).toBe(false)
  })

  it('says out loud that the agent needs a permission', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Удали старые логи пожалуйста')
    h.pause()
    h.state('waiting', {
      kind: 'permission',
      requestId: 'r1',
      description: 'rm -rf logs',
      toolName: 'Bash',
    } as Conversation['pending'])

    expect(h.says(h.speak())[0]?.text).toContain('Нужно разрешение: rm -rf logs.')
  })

  it('closes Deepgram while paused and opens it again on resume', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    const before = h.sockets.length

    h.call.pause()
    expect(h.lastState()).toMatchObject({ call: { state: 'paused' } })
    h.call.mic(new Uint8Array(10))
    h.call.resume()
    await settle()

    expect(h.sockets.length).toBeGreaterThan(before)
    expect(h.lastState()).toMatchObject({ call: { state: 'listening' } })
  })

  it('ends the call with the key rejected when Deepgram will not take it', async () => {
    const h = harness()

    h.checkKey.mockResolvedValueOnce('invalid' as never)
    h.call.start([])
    await settle()

    for (let attempt = 0; attempt < 5; attempt += 1) {
      h.listen()?.handlers.close(1006)
      h.timers.find((timer) => timer.ms <= 4000)?.run()
    }

    await settle()
    expect(h.ended).toEqual(['keyRejected'])
    expect(h.cues.at(-1)).toEqual({ kind: 'ended', reason: 'keyRejected', conversationId: 'c1' })
  })

  it('works out what was heard when the answer had already arrived whole', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Раз два три четыре.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 1000)
    h.call.stop()

    expect(h.says(h.speak()).some((message) => message.type === 'Interrupt')).toBe(false)
    expect(h.notices).toContainEqual({ code: 'voice-heard', detail: 'Раз два' })
  })

  it('stops an answer that has no sound yet on Stop', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Первая фраза. Вторая', true))
    const spoken = h.says(h.speak()).length

    h.call.stop()
    h.call.feed(h.answer('Первая фраза. Вторая фраза.', false))

    expect(h.interrupt).toHaveBeenCalled()
    expect(h.says(h.speak()).filter((message) => message.type === 'Speak')).toHaveLength(spoken)
  })

  it('keeps an answer said during a pause for after it, on a new epoch', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Первый ответ. ', true))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 500))
    h.call.stop()
    h.call.pause()
    const sockets = h.sockets.length

    h.call.feed({
      conversationId: 'c1',
      upserts: [
        {
          kind: 'assistant',
          id: 'a2',
          parentToolUseId: null,
          text: 'Почта пуста.',
          streaming: false,
        },
      ],
    })
    expect(h.sockets).toHaveLength(sockets)

    h.call.resume()
    await settle()

    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 2 })
    expect(h.says(h.speak())).toContainEqual({ type: 'Speak', text: 'Почта пуста. ' })
  })

  it('ends cleanly when the conversation is gone even if stopping it throws', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.interrupt.mockImplementation(() => {
      throw new Error('no conversation')
    })
    h.turn('EndOfTurn', 'подожди')
    h.call.conversation(null)

    expect(h.ended).toEqual(['conversationGone'])
    expect(h.cues.at(-1)).toMatchObject({ kind: 'ended', reason: 'conversationGone' })
  })

  it('ends the call after a minute without the line', () => {
    const h = harness()

    h.call.start([])
    h.call.lineLost()
    h.timers.find((timer) => timer.ms === 60_000)?.run()

    expect(h.ended).toEqual(['lostLine'])
    expect(h.notices).toEqual([
      { code: 'voice-started', detail: 'desktop' },
      { code: 'voice-ended', detail: 'lostLine' },
    ])
  })
})

/** Звонок владельца 2026-11-21: русская реплика с ярлыком pt и русский ответ с цитатой. */
const RUSSIAN_LINE =
  'Ok, a теперь посмотри за последние десять минут в WhatsApp были какие-нибудь сообщения?'
const RUSSIAN_ANSWER =
  'За последние десять минут в WhatsApp была только переписка с Бьянкой. В 22:39 ты написал ей «hmm poquito», а в 22:40 она ответила с улыбкой, что ты заработаешь больше нежности поцелуями, и прислала эмодзи с поцелуем. Больше сообщений не было.'

describe('VoiceCall: the pause button (ADR 0150)', () => {
  const speeches = (h: ReturnType<typeof harness>) =>
    h.says(h.speak()).filter((message) => message.type === 'Speak' || message.type === 'Flush')

  it('goes quiet at once and says the cut sentence again from its start on resume', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Первое предложение тут. Второе предложение здесь.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    // Четыре слова из шести прозвучали: второе предложение оборвано на середине.
    h.call.played(0, 1400)

    h.call.pause()

    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 1 })
    expect(h.lastState()).toMatchObject({ call: { state: 'paused' } })

    const listenSent = h.listen()?.sent.length

    h.call.mic(new Uint8Array(10))
    expect(h.listen()?.sent.length).toBe(listenSent)

    h.call.resume()
    await settle()

    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 2 })
    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Второе предложение здесь. ' },
      { type: 'Flush' },
    ])
  })

  it('says a streaming answer from its start when its sound had not all come yet', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Раз два. Три четыре. Пять', true))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 600))
    h.call.played(0, 600)
    h.call.pause()

    // Модель дописала ответ, пока звонок стоял: синтез не открывается до продолжения.
    const sockets = h.sockets.length

    h.call.feed(h.answer('Раз два. Три четыре. Пять шесть.', false))
    expect(h.sockets).toHaveLength(sockets)

    h.call.resume()
    await settle()

    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Раз два. ' },
      { type: 'Speak', text: 'Три четыре. ' },
      { type: 'Speak', text: 'Пять шесть. ' },
      { type: 'Flush' },
    ])
  })

  it('does not say again an answer heard to its end before the pause', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Готово.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 500))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 480)
    h.call.pause()
    h.call.resume()
    await settle()

    expect(speeches(h)).toEqual([])
  })

  it('keeps a walkthrough phrase waiting through the pause and hears it out after', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()

    const { spoken } = h.call.show.say('Это меню настроек.')
    let heard: boolean | null = null

    void spoken.then((value) => {
      heard = value
    })
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 800))
    h.call.played(0, 200)
    h.call.pause()
    await settle()
    expect(heard).toBeNull()

    // Фраза инструмента за паузу встаёт во рот, а не пропадает.
    const later = h.call.show.say('А это кнопка выхода.')

    h.call.resume()
    await settle()
    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Это меню настроек. ' },
      { type: 'Flush' },
      { type: 'Speak', text: 'А это кнопка выхода. ' },
      { type: 'Flush' },
    ])

    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 300))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(2, 300)
    await settle()
    expect(heard).toBe(true)

    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 300))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(2, 600)
    await expect(later.spoken).resolves.toBe(true)
  })

  it('lets live() wait for the resume, and for the end of the call', async () => {
    const h = harness('ready')
    const done: string[] = []

    h.call.start([])
    await settle()
    await h.call.live()

    h.call.pause()
    void h.call.live().then(() => done.push('resumed'))
    await settle()
    expect(done).toEqual([])

    h.call.resume()
    await settle()
    expect(done).toEqual(['resumed'])

    h.call.pause()
    void h.call.live().then(() => done.push('ended'))
    h.call.end('hangup')
    await settle()
    expect(done).toEqual(['resumed', 'ended'])
  })

  it('drops the half-said line on pause and lets the finished one go to the chat', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Открой настройки')
    h.turn('Update', 'А потом ещё')
    expect(h.lastState()).toMatchObject({ call: { heard: 'Открой настройки А потом ещё' } })

    h.call.pause()

    expect(h.sent).toEqual([
      { text: 'Открой настройки', voice: { lang: 'ru', heard: null, screen: 'ready' } },
    ])
    expect(h.lastState()).toMatchObject({ call: { heard: '', state: 'paused' } })
    expect(h.call.show.hearing()).toBe(false)
  })

  it('does not count the pause as silence of the call', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.call.pause()
    expect(h.timers.some((timer) => timer.ms === SILENCE_MS)).toBe(false)

    h.call.resume()
    await settle()
    expect(h.timers.filter((timer) => timer.ms === SILENCE_MS)).toHaveLength(1)
  })

  it('does not answer a line on its own while paused', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.call.show.showing(true)
    h.call.pause()
    h.call.show.acknowledge('ru')
    h.call.resume()
    await settle()

    expect(speeches(h)).toEqual([])
  })
})

describe('VoiceCall: the voice of an answer', () => {
  it('speaks a Russian answer with a Spanish quote in the Russian voice after a line Flux called pt', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', RUSSIAN_LINE, ['pt'])
    h.pause()
    expect(h.sent.at(-1)?.voice.lang).toBe('ru')

    h.state('running')
    h.call.feed(h.answer(RUSSIAN_ANSWER.slice(0, 120), true))
    h.call.feed(h.answer(RUSSIAN_ANSWER, false))

    const used = h.speakers().filter((socket) => h.says(socket).some((m) => m.type === 'Speak'))

    expect(used.map((socket) => socket.url)).toEqual([expect.stringContaining('flux-olga-ru')])
    expect(h.speakers().some((socket) => socket.url.includes('mariana'))).toBe(false)
  })

  it('follows the language of the answer, not of the line it answers', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'What came in on WhatsApp in the last ten minutes?', ['en'])
    h.pause()
    h.state('running')
    h.call.feed(h.answer('Только переписка с Бьянкой, больше ничего.', false))

    expect(h.speak()?.url).toContain('flux-olga-ru')
  })

  it('waits for enough words before it picks a voice for a streaming answer', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Ok. ', true))
    expect(h.speakers().some((socket) => h.says(socket).some((m) => m.type === 'Speak'))).toBe(
      false,
    )

    h.call.feed(h.answer('Ok. The build is green and all the tests pass. ', true))
    await settle()
    expect(h.speak()?.url).toContain('flux-paige-en')
    expect(h.says(h.speak()).filter((m) => m.type === 'Speak')).toEqual([
      { type: 'Speak', text: 'Ok. ' },
      { type: 'Speak', text: 'The build is green and all the tests pass. ' },
    ])
  })
})

describe('VoiceCall: Stop and the kept answer', () => {
  it('starts a new epoch on Stop even when nothing is left to say', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.call.stop()

    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 1 })
    expect(h.interrupt).not.toHaveBeenCalled()
  })

  it('keeps the sound of an answer said in full, and not of a cut one', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Почта пуста. Новых писем нет.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 300))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))

    expect(h.spoken).toHaveLength(1)
    expect(h.spoken[0]).toMatchObject({
      language: 'ru',
      voice: 'flux-olga-ru',
      speed: 1,
      text: 'Почта пуста. Новых писем нет.',
    })
    expect(h.spoken[0]?.pcm.byteLength).toBe(PLAY_BYTES_PER_MS * 300)

    h.call.feed(h.answer('Первая фраза. Вторая фраза.', false, 'a2'))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 300))
    h.call.stop()
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))

    expect(h.spoken).toHaveLength(1)
  })
})

describe('VoiceCall with the screen: a walkthrough inside the call (ADR 0134, 0140)', () => {
  const tool = (status: 'running' | 'done', id = 't1'): FeedPatch => ({
    conversationId: 'c1',
    upserts: [
      {
        kind: 'tool',
        id,
        parentToolUseId: null,
        name: 'mcp__walkthrough__highlight',
        status,
      } as FeedPatch['upserts'][number],
    ],
  })

  it('starts quiet and marks lines with the screen: ready, then showing', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()

    // Звонок не спрашивает сам, что показать: показ начнёт модель по просьбе человека.
    expect(h.says(h.speak())).toEqual([])
    expect(h.lastState()).toMatchObject({ call: { screen: 'ready' } })

    h.turn('EndOfTurn', 'Покажи, что ты сделал')
    h.pause()
    h.call.show.showing(true)
    expect(h.lastState()).toMatchObject({ call: { screen: 'showing' } })
    h.state('idle')
    h.turn('EndOfTurn', 'А это что')
    h.pause()

    expect(h.sent).toEqual([
      { text: 'Покажи, что ты сделал', voice: { lang: 'ru', heard: null, screen: 'ready' } },
      { text: 'А это что', voice: { lang: 'ru', heard: null, screen: 'showing' } },
    ])
  })

  it('answers when the words said before a tool call have been heard, not the ones after', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Это кнопка Deploy. ', false, 'a1'))
    h.call.feed(tool('running'))

    const { spoken } = await h.call.show.speechSoFar()
    let heard: boolean | null = null

    void spoken.then((value) => {
      heard = value
    })

    // Модель уже пишет следующую фразу - её такт этой метки не ждёт.
    h.call.feed(h.answer('Она публикует проект. ', true, 'a2'))
    const [voice] = h.speakers()

    voice?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    voice?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 400))
    voice?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    await settle()
    expect(heard).toBeNull()

    h.call.played(0, 400)
    await settle()
    expect(heard).toBe(true)
  })

  it('reports cut words when the person talks over them', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(h.answer('Сейчас нажму Settings. ', false, 'a1'))
    h.call.feed(tool('running'))

    const { spoken } = await h.call.show.speechSoFar()

    h.call.stop()

    await expect(spoken).resolves.toBe(false)
  })

  it('does not wait for the feed forever when the tool call is not shown in it', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()

    const pending = h.call.show.speechSoFar()

    h.timers.find((timer) => timer.ms === 400)?.run()

    await expect(pending).resolves.toHaveProperty('spoken')
  })

  it('gives a line to a walkthrough that waits for the person instead of the chat', async () => {
    const taken: string[] = []
    const h = harness('ready', (utterance) => {
      taken.push(utterance.text)

      return true
    })

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Готово, нажал')
    h.pause()

    expect(taken).toEqual(['Готово, нажал'])
    expect(h.sent).toEqual([])
  })

  // ADR 0135: человек договорил - звонок в показе отзывается сразу, а не молчит, пока модель думает.
  it('answers a line at once while the model thinks during the showing', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Покажи настройки')
    h.pause()
    // До показа звонок обычный: отвечает модель, своих откликов нет.
    expect(h.says(h.speak())).toEqual([])

    h.call.show.showing(true)
    h.turn('EndOfTurn', 'Покажи настройки')
    h.pause()

    expect(h.says(h.speak())).toContainEqual({ type: 'Speak', text: 'Хорошо, секунду. ' })

    h.turn('EndOfTurn', 'А где тёмная тема')
    h.pause()

    expect(h.says(h.speak())).toContainEqual({ type: 'Speak', text: 'Так, смотрю. ' })
  })

  it('does not answer a plain call line or a stop on its own', async () => {
    const plain = harness()

    plain.call.start([])
    await settle()
    plain.turn('EndOfTurn', 'Посмотри почту')
    plain.pause()
    expect(plain.sockets.filter((socket) => socket.url.includes('/v2/speak'))).toHaveLength(1)
    expect(plain.says(plain.speak())).toEqual([])

    const show = harness('ready')

    show.call.start([])
    await settle()
    show.call.show.showing(true)
    show.turn('EndOfTurn', 'Стоп')
    expect(show.says(show.speak()).map((message) => message.text)).not.toContain(
      'Хорошо, секунду. ',
    )
  })

  it('speaks a tool phrase on its own turn and says when it was heard', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()

    const { spoken } = h.call.show.say('Это меню настроек.')
    const voice = h.speak()

    expect(h.says(voice)).toContainEqual({ type: 'Speak', text: 'Это меню настроек. ' })
    voice?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    voice?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 200))
    voice?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    voice?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    voice?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 300))
    voice?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 500)

    await expect(spoken).resolves.toBe(true)
  })

  // Пока показ ждёт ответа, короткое «да» - ответ, а не поддакивание работающему агенту.
  it('takes a short yes for an answer while the walkthrough listens', async () => {
    const taken: string[] = []
    const h = harness('ready', (utterance) => {
      taken.push(utterance.text)

      return true
    })

    h.call.start([])
    await settle()
    h.state('running')
    h.turn('EndOfTurn', 'Да')
    h.pause()
    expect(taken).toEqual([])

    h.call.show.listen(true)
    expect(h.lastState()).toMatchObject({ call: { state: 'listening' } })
    h.turn('EndOfTurn', 'Да')
    h.pause()
    expect(taken).toEqual(['Да'])

    h.call.show.listen(false)
    expect(h.lastState()).toMatchObject({ call: { state: 'thinking' } })
  })

  it('tells the model how many marks the person drew with the line in any call with the screen (ADR 0153)', async () => {
    const drawn = vi.fn(() => 2)
    const h = harness('ready', undefined, drawn)

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Вот это место')
    h.pause()

    expect(h.sent.at(-1)).toEqual({
      text: 'Вот это место',
      voice: { lang: 'ru', heard: null, screen: 'ready', drawn: 2 },
    })

    h.call.show.showing(true)
    h.turn('EndOfTurn', 'Что это такое')
    h.pause()

    expect(h.sent.at(-1)).toEqual({
      text: 'Что это такое',
      voice: { lang: 'ru', heard: null, screen: 'showing', drawn: 2 },
    })
  })

  it('does not ask for marks in a call without the screen', async () => {
    const drawn = vi.fn(() => 2)
    const h = harness(null, undefined, drawn)

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Привет')
    h.pause()

    expect(drawn).not.toHaveBeenCalled()
    expect(h.sent.at(-1)).toEqual({ text: 'Привет', voice: { lang: 'ru', heard: null } })
  })
})

describe('VoiceCall: the person cuts in in their own language (ADR 0151)', () => {
  /** Ответ звучит: синтез начал, конечная точка проиграла немного. */
  const speaking = (h: ReturnType<typeof harness>, text: string) => {
    h.call.feed(h.answer(text, true))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.call.played(0, 600)
  }

  it('stops a Spanish answer on «стой» and gives the Russian lines to the agent', async () => {
    const h = harness(null, undefined, undefined, { languageMode: 'es' })

    h.call.start([])
    await settle()
    // Испанский звонок слышит и другие языки человека: без подсказки ru Flux молчал.
    expect(h.listen()?.url).toContain('language_hint=es&language_hint=ru')

    // До обращения русская реплика в испанском звонке - чужая речь рядом (ADR 0138).
    h.turn('EndOfTurn', 'вернись на шаг назад')
    h.pause()
    expect(h.sent).toEqual([])

    h.state('running')
    speaking(h, 'Este es el emulador del banco central. ')
    h.turn('StartOfTurn', 'Стой')

    expect(h.interrupt).toHaveBeenCalled()
    expect(h.says(h.speak()).some((message) => message.type === 'Interrupt')).toBe(true)

    h.turn('EndOfTurn', 'Стой, стой, слушай меня')
    h.pause()
    h.state('idle')
    h.turn('EndOfTurn', 'вернись на шаг назад')
    h.pause()

    expect(h.sent.map(({ text, voice }) => [text, voice.lang])).toEqual([
      ['Стой, стой, слушай меня', 'es'],
      ['вернись на шаг назад', 'es'],
    ])
  })

  it('keeps the language the person cut in with through the pause', async () => {
    const h = harness(null, undefined, undefined, { languageMode: 'es' })

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Слушай, покажи ещё раз')
    h.pause()
    h.call.pause()
    h.call.resume()
    await settle()
    h.turn('EndOfTurn', 'а теперь покажи сумму')
    // Паузы ждут уже новые уши - их будильник последний.
    h.timers
      .filter((timer) => timer.ms === PAUSE_MS)
      .at(-1)
      ?.run()

    expect(h.sent.map(({ text }) => text)).toEqual([
      'Слушай, покажи ещё раз',
      'а теперь покажи сумму',
    ])
  })
})

describe('VoiceCall: the call ends after the showing (ADR 0151)', () => {
  const afterShow = (h: ReturnType<typeof harness>) =>
    h.timers.filter((timer) => timer.ms === AFTER_SHOW_MS)

  /** Показ был и кончился, агент договорил прощание и свободен. */
  const showed = async (h: ReturnType<typeof harness>) => {
    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.showing(true)
    h.call.show.showing(false)
    expect(afterShow(h)).toEqual([])

    h.call.feed(h.answer('Terminamos el escenario. ', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 500))
    h.state('idle')
    // Прощание ещё звучит - трубку не кладут.
    expect(afterShow(h)).toEqual([])

    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 500)
  }

  it('hangs up when the person says nothing for 5 seconds after the last words', async () => {
    const h = harness('ready')

    await showed(h)
    expect(afterShow(h)).toHaveLength(1)

    afterShow(h)[0]?.run()

    expect(h.ended).toEqual(['showDone'])
    expect(h.cues).toContainEqual({ kind: 'ended', reason: 'showDone', conversationId: 'c1' })
  })

  it('does not hang up while the person talks, and waits for the answer to their line', async () => {
    const h = harness('ready')

    await showed(h)
    h.turn('StartOfTurn', 'Una pregunta')
    expect(afterShow(h)).toEqual([])

    h.turn('EndOfTurn', 'Una pregunta más')
    h.pause()
    expect(h.sent).toHaveLength(1)
    // Реплика ещё в пути к агенту - он вот-вот ответит.
    expect(afterShow(h)).toEqual([])
    await settle()
    h.state('running')
    expect(afterShow(h)).toEqual([])

    // Ответил и замолчал - снова пять секунд тишины до трубки.
    h.state('idle')
    expect(afterShow(h)).toHaveLength(1)
  })

  it('does not hang up on silence while paused or muted, nor in a call without a showing', async () => {
    const h = harness('ready')

    await showed(h)
    h.call.pause()
    expect(afterShow(h)).toEqual([])
    h.call.resume()
    await settle()
    h.call.mute(true)
    expect(afterShow(h)).toEqual([])
    h.call.mute(false)
    expect(afterShow(h)).toHaveLength(1)

    const plain = harness('ready')

    plain.call.start([])
    await settle()
    plain.state('idle')
    expect(afterShow(plain)).toEqual([])
  })
})
