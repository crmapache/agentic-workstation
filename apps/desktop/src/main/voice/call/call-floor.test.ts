import { it, expect, describe } from 'vitest'

import type { FeedPatch } from '@shared/conversation-feed'

import { PLAY_BYTES_PER_MS } from '../deepgram/flux-speak'
import { CONTINUE_MS } from './call-brain'
import { FLOOR_QUIET_MS } from './call-floor'
import { settle, harness } from './__fixtures__/call-harness'

type Harness = ReturnType<typeof harness>

/** Что ушло в синтез: фразы и концы ходов. */
const speeches = (h: Harness) =>
  h.says(h.speak()).filter((message) => message.type === 'Speak' || message.type === 'Flush')

/** Ответ модели звучит: синтез начал, звук пришёл целиком, конечная точка доиграла до playedMs. */
const sounding = async (h: Harness, text: string, audioMs: number, playedMs: number) => {
  h.call.start([])
  await settle()
  h.state('running')
  h.call.feed(h.answer(text, false))
  h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
  h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * audioMs))
  h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
  h.call.played(0, playedMs)
}

const quiet = (h: Harness) => h.cues.some((cue) => cue.kind === 'stopPlayback')

describe('VoiceCall: the person takes the floor (ADR 0187)', () => {
  it('goes quiet on the first sure word and stops the agent once the line is theirs', async () => {
    const h = harness()

    await sounding(h, 'Первое предложение тут. Второе предложение здесь.', 2000, 1400)
    h.turn('StartOfTurn', 'Нет')

    expect(h.cues).toContainEqual({ kind: 'stopPlayback', epoch: 1 })
    expect(h.interrupt).not.toHaveBeenCalled()

    const opened = h.speakers().length

    // Модель дописывает, пока человек говорит: ничего не звучит.
    h.call.feed(h.answer('Третье.', false, 'a2'))
    h.turn('EndOfTurn', 'Нет, покажи вторую')
    h.pause()

    expect(h.interrupt).toHaveBeenCalled()
    expect(h.sent).toEqual([])

    h.state('idle')
    await settle()

    expect(h.sent).toEqual([
      {
        text: 'Нет, покажи вторую',
        voice: { lang: 'ru', heard: 'Первое предложение тут. Второе' },
      },
    ])
    // Ни недосказанное, ни дописанное за реплику не звучит: синтез больше не открывался.
    expect(h.speakers()).toHaveLength(opened)
  })

  it('says the cut sentence again when the words were its own echo', async () => {
    const h = harness()

    await sounding(
      h,
      'Это задача из трекера. Вот весь конвейер. Теперь открою настройки звука.',
      2000,
      1500,
    )
    // «задача» звучала две фразы назад - короткая реплика с этим не сверяется: агент замолкает.
    h.turn('StartOfTurn', 'задача')
    expect(quiet(h)).toBe(true)

    h.turn('EndOfTurn', 'Это задача из трекера')
    h.pause()
    await settle()

    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent).toEqual([])
    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Теперь открою настройки звука. ' },
      { type: 'Flush' },
    ])
  })

  it('goes on after a noise that was not a line', async () => {
    const h = harness()

    await sounding(h, 'Первое предложение тут. Второе предложение здесь.', 2000, 1400)
    h.turn('StartOfTurn', 'Нет', ['ru'], 0.9)
    h.turn('EndOfTurn', 'Нет', ['ru'], 0.3)
    h.pause()
    await settle()

    expect(h.sent).toEqual([])
    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Второе предложение здесь. ' },
      { type: 'Flush' },
    ])
  })

  it('lets the agent go on when the person says nothing more for a while', async () => {
    const h = harness()

    await sounding(h, 'Первое предложение тут. Второе предложение здесь.', 2000, 1400)
    h.turn('StartOfTurn', 'Нет')
    h.timers.find((timer) => timer.ms === FLOOR_QUIET_MS)?.run()
    await settle()

    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Второе предложение здесь. ' },
      { type: 'Flush' },
    ])
  })

  it('does not let the agent start talking over the person', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    h.turn('StartOfTurn', 'А ещё')
    h.call.feed(h.answer('Сейчас покажу почту.', false))
    await settle()

    expect(speeches(h)).toEqual([])

    h.turn('EndOfTurn', 'А ещё календарь на завтра')
    h.pause()

    // Агент заговорил бы поверх человека - его ход остановлен, сказанное не прозвучит.
    expect(h.interrupt).toHaveBeenCalled()
    h.state('idle')
    await settle()

    expect(speeches(h)).toEqual([])
    expect(h.sent.map((line) => line.text)).toEqual(['А ещё календарь на завтра'])
  })

  it('sends the rest of a thought as its continuation before the agent answers', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Посмотри мои встречи')
    h.pause()
    h.state('running')
    h.turn('StartOfTurn', 'на завтра')
    h.turn('EndOfTurn', 'на завтра')
    h.pause()

    expect(h.interrupt).toHaveBeenCalled()

    h.state('idle')
    await settle()

    expect(h.sent).toEqual([
      { text: 'Посмотри мои встречи', voice: { lang: 'ru', heard: null } },
      { text: 'на завтра', voice: { lang: 'ru', heard: null, continues: true } },
    ])
  })

  it('takes a line after the answer has sounded as a new one, without stopping the work', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Посмотри мои встречи')
    h.pause()
    h.state('running')
    h.call.feed(h.answer('Сейчас посмотрю.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 500))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 500)
    h.turn('EndOfTurn', 'И почту тоже глянь')
    h.pause()

    // Агент молча работает инструментом: реплика уходит ему сразу, работа не рвётся.
    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent.at(-1)).toEqual({
      text: 'И почту тоже глянь',
      voice: { lang: 'ru', heard: null },
    })
  })

  it('keeps a short answer even when the agent said that word before', async () => {
    const h = harness()

    await sounding(
      h,
      'Нет, это не та папка. Вот весь конвейер. Теперь открою настройки звука.',
      2000,
      1500,
    )
    h.turn('StartOfTurn', 'Нет')
    h.turn('EndOfTurn', 'Нет')
    h.pause()

    expect(h.interrupt).toHaveBeenCalled()
    h.state('idle')
    await settle()

    expect(h.sent.map((line) => line.text)).toEqual(['Нет'])
  })

  it('does not take a line for a continuation after one sent in the middle of the work', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.state('running')
    // Модель молча работает: реплики уходят ей посреди хода, работа не рвётся.
    h.turn('EndOfTurn', 'И почту тоже глянь')
    h.pause()
    h.turn('EndOfTurn', 'И календарь тоже')
    h.pause()

    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent.map((line) => line.voice.continues)).toEqual([undefined, undefined])
  })

  it('does not take a line for a continuation long after the one that started the work', async () => {
    const h = harness()

    h.call.start([])
    await settle()
    h.turn('EndOfTurn', 'Прогони все тесты проекта')
    h.pause()
    h.state('running')
    // Модель долго молча работает - новая реплика уже не пауза посреди прошлой мысли.
    h.clock.now = CONTINUE_MS + 1000
    h.turn('EndOfTurn', 'И потом собери отчёт')
    h.pause()

    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent.at(-1)).toEqual({
      text: 'И потом собери отчёт',
      voice: { lang: 'ru', heard: null },
    })
  })

  it('tells the model what was heard on Stop pressed while the person had the floor', async () => {
    const h = harness()

    await sounding(h, 'Первое предложение тут. Второе предложение здесь.', 2000, 1400)
    h.turn('StartOfTurn', 'Эм')
    h.call.stop()

    expect(h.notices).toContainEqual({
      code: 'voice-heard',
      detail: 'Первое предложение тут. Второе',
    })

    h.turn('EndOfTurn', 'Эм', ['ru'], 0.3)
    h.pause()
    h.state('idle')
    h.turn('EndOfTurn', 'Покажи лучше другое')
    h.pause()

    expect(h.sent.at(-1)).toEqual({
      text: 'Покажи лучше другое',
      voice: { lang: 'ru', heard: 'Первое предложение тут. Второе' },
    })
  })

  it('gives the spoken words back after a pause of the call while the person had the floor', async () => {
    const h = harness()

    await sounding(h, 'Первое предложение тут. Второе предложение здесь.', 2000, 1400)
    h.turn('StartOfTurn', 'Нет')
    h.call.pause()
    h.call.resume()
    await settle()

    expect(speeches(h)).toEqual([
      { type: 'Speak', text: 'Второе предложение здесь. ' },
      { type: 'Flush' },
    ])
  })
})

describe('VoiceCall with the screen: the showing waits for the person (ADR 0187)', () => {
  const tool: FeedPatch = {
    conversationId: 'c1',
    upserts: [
      {
        kind: 'tool',
        id: 't1',
        parentToolUseId: null,
        name: 'mcp__walkthrough__show',
        status: 'running',
      } as FeedPatch['upserts'][number],
    ],
  }

  /** Такт показа: прозвучит ли сказанное до этой минуты; ещё не решено - null. */
  const showBeat = async (h: Harness) => {
    const { spoken } = await h.call.show.speechSoFar()
    let outcome: boolean | null = null

    void spoken.then((value) => (outcome = value))
    await settle()

    return { outcome: () => outcome }
  }

  it('holds the next step while the person talks and lets it go after their echo', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(tool)
    h.turn('StartOfTurn', 'А где')

    const beat = await showBeat(h)

    expect(beat.outcome()).toBeNull()

    h.turn('EndOfTurn', 'А где', ['ru'], 0.3)
    h.pause()
    await settle()

    expect(beat.outcome()).toBe(true)
  })

  it('drops the next step when the person said their own line', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.feed(tool)
    h.turn('StartOfTurn', 'А где')

    const beat = await showBeat(h)

    h.turn('EndOfTurn', 'А где тёмная тема')
    h.pause()
    await settle()

    expect(beat.outcome()).toBe(false)
  })

  it('stops the model standing on a step of the showing so the line reaches it first', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.showing(true)
    h.call.feed(tool)
    h.turn('EndOfTurn', 'А где тёмная тема')
    h.pause()

    expect(h.interrupt).toHaveBeenCalled()
    expect(h.sent).toEqual([])

    h.state('idle')
    await settle()

    expect(h.sent.map((line) => line.text)).toEqual(['А где тёмная тема'])
  })

  // Колонки: ход Flux с эхом ответа кончается уже после того, как ответ смолк.
  it('does not take the tail of its own echo after the answer ended for the person', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.showing(true)
    h.call.feed(h.answer('Первое предложение тут. Теперь открою настройки звука.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.turn('StartOfTurn', 'Первое предложение')
    h.call.played(0, 2000)

    const { spoken } = h.call.show.say('Это кнопка звука.')
    let heard: boolean | null = null

    void spoken.then((value) => (heard = value))
    h.turn('EndOfTurn', 'Первое предложение тут теперь открою настройки звука')
    h.pause()
    await settle()

    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent).toEqual([])
    expect(heard).toBeNull()
    expect(speeches(h)).toContainEqual({ type: 'Speak', text: 'Это кнопка звука. ' })
  })

  it('does not take a short tail of its own echo for the person either', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.call.show.showing(true)
    h.call.feed(h.answer('Первое предложение тут. Теперь открою настройки звука.', false))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 2000))
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechMetadata' }))
    h.call.played(0, 1800)
    h.turn('StartOfTurn', 'настройки')
    h.call.played(0, 2000)
    h.call.show.say('Это кнопка звука.')
    h.turn('EndOfTurn', 'настройки звука')
    h.pause()
    await settle()

    expect(h.interrupt).not.toHaveBeenCalled()
    expect(h.sent).toEqual([])
  })

  it('does not tell the model it was cut off when the person spoke over a phrase of the call', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.call.show.showing(true)
    h.turn('EndOfTurn', 'Покажи настройки')
    h.pause()
    await settle()
    // Звучит отклик звонка «Хорошо, секунду» - это не ответ модели.
    h.speak()?.handlers.text(JSON.stringify({ type: 'SpeechStarted' }))
    h.speak()?.handlers.audio(Buffer.alloc(PLAY_BYTES_PER_MS * 1000))
    h.call.played(0, 500)
    h.turn('StartOfTurn', 'А ещё')
    h.turn('EndOfTurn', 'А ещё тёмную тему')
    h.pause()

    expect(h.sent.at(-1)?.voice.heard).toBeNull()
    expect(h.notices.filter((notice) => notice.code === 'voice-heard')).toEqual([])
  })

  it('keeps a highlight phrase that has not sounded yet out of the speaker while the person talks', async () => {
    const h = harness('ready')

    h.call.start([])
    await settle()
    h.state('running')
    h.turn('StartOfTurn', 'Подожди-ка')

    const { spoken } = h.call.show.say('Это кнопка сохранения.')
    let heard: boolean | null = null

    void spoken.then((value) => (heard = value))
    await settle()

    expect(speeches(h)).toEqual([])

    h.turn('EndOfTurn', 'Подожди-ка, а где отмена')
    h.pause()
    await settle()

    expect(heard).toBe(false)
    expect(speeches(h)).toEqual([])
  })
})
