import { it, expect, describe } from 'vitest'

import type { VoiceLanguage } from '@shared/voice'

import type { FluxTurn } from '../deepgram/flux-turn'
import { judgeBargeIn } from './barge-in'
import type { Utterance } from './utterances'
import { PAUSE_MS, pickLanguage, UtteranceDesk } from './utterances'
import { isEcho, isStopOnly, hasStopWord, isAddressed, isBackchannel } from './voice-words'

const turn = (
  event: FluxTurn['event'],
  transcript: string,
  confidence = 0.95,
  languages: string[] = ['ru'],
): FluxTurn => ({
  event,
  turnIndex: 0,
  transcript,
  words: transcript
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({ word, confidence })),
  languages,
})

const desk = (busy = false) => {
  const heard: string[] = []
  const said: Utterance[] = []
  const aside: string[] = []
  const dropped: number[] = []
  const timers: Array<{ run: () => void; ms: number }> = []
  const clock = { now: 0 }
  const subject = new UtteranceDesk({
    mode: 'multi',
    timer: (run, ms) => {
      const entry = { run, ms }

      timers.push(entry)

      return () => timers.splice(timers.indexOf(entry), 1)
    },
    now: () => clock.now,
    onHeard: (text) => heard.push(text),
    onUtterance: (utterance) => said.push(utterance),
    onAside: (text) => aside.push(text),
    onDropped: () => dropped.push(clock.now),
    isAgentBusy: () => busy,
  })
  /** Человек молчит, пока не кончится пауза: то, что ждало, уходит. */
  const pause = () => timers.shift()?.run()

  return { subject, heard, said, aside, dropped, timers, clock, pause }
}

describe('UtteranceDesk', () => {
  it('sends a Russian line as Russian even when Flux labels it Portuguese', () => {
    const { subject, said, pause } = desk()

    subject.turn(
      turn(
        'EndOfTurn',
        'Ok, a теперь посмотри за последние десять минут в WhatsApp были какие-нибудь сообщения?',
        0.9,
        ['pt'],
      ),
    )
    pause()

    expect(said[0]?.language).toBe('ru')
  })

  it('shows the live text and sends the line with its language after the pause', () => {
    const { subject, heard, said, timers, pause } = desk()

    subject.turn(turn('StartOfTurn', 'Посмотри'))
    subject.turn(turn('EndOfTurn', 'Посмотри встречи на завтра'))

    expect(said).toEqual([])
    expect(timers.map((timer) => timer.ms)).toEqual([PAUSE_MS])
    expect(heard).toEqual(['Посмотри', 'Посмотри встречи на завтра'])

    pause()
    expect(said).toEqual([{ text: 'Посмотри встречи на завтра', language: 'ru' }])
    expect(heard.at(-1)).toBe('')
  })

  it('glues a phrase Flux cut on a short pause into one line', () => {
    const { subject, said, timers, clock, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Найди эту точку на карте'))
    clock.now = 1200
    subject.turn(turn('StartOfTurn', 'и построить'))
    expect(timers).toHaveLength(0)
    subject.turn(turn('EndOfTurn', 'и построить до неё маршрут.'))
    pause()

    expect(said).toEqual([
      { text: 'Найди эту точку на карте и построить до неё маршрут.', language: 'ru' },
    ])
  })

  it('counts the pause from the last word, not from Flux closing the turn', () => {
    const { subject, said, timers, clock } = desk()

    subject.turn(turn('StartOfTurn', 'Посмотри'))
    clock.now = 300
    subject.turn(turn('Update', 'Посмотри почту'))
    clock.now = 500
    subject.turn(turn('Update', 'Посмотри почту'))
    clock.now = 600
    subject.turn(turn('EndOfTurn', 'Посмотри почту.'))
    expect(timers.map((timer) => timer.ms)).toEqual([PAUSE_MS - 300])
    expect(said).toEqual([])
  })

  it('sends at once when Flux closed the turn after the pause had passed', () => {
    const { subject, said, timers, clock } = desk()

    subject.turn(turn('StartOfTurn', 'Посмотри почту за сегодня'))
    clock.now = PAUSE_MS
    subject.turn(turn('EndOfTurn', 'Посмотри почту за сегодня'))

    expect(timers).toHaveLength(0)
    expect(said).toEqual([{ text: 'Посмотри почту за сегодня', language: 'ru' }])
  })

  it('does not hold back a stop word', () => {
    const { subject, said, timers } = desk()

    subject.turn(turn('EndOfTurn', 'Стоп'))

    expect(timers).toHaveLength(0)
    expect(said).toEqual([{ text: 'Стоп', language: 'ru' }])
  })

  it('keeps waiting through updates without words', () => {
    const { subject, timers } = desk()

    subject.turn(turn('EndOfTurn', 'Посмотри почту за сегодня'))
    subject.turn(turn('Update', ''))

    expect(timers).toHaveLength(1)
  })

  it('still sends the line said before a turn over the answer that was skipped', () => {
    const { subject, said, heard, timers, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Посмотри почту за сегодня'))
    subject.turn(turn('StartOfTurn', 'угу'))
    expect(timers).toHaveLength(0)

    subject.skip()
    expect(heard.at(-1)).toBe('Посмотри почту за сегодня')
    pause()

    expect(said).toEqual([{ text: 'Посмотри почту за сегодня', language: 'ru' }])
  })

  it('drops backchannel only while the agent is busy', () => {
    const busy = desk(true)

    busy.subject.turn(turn('EndOfTurn', 'угу'))
    busy.pause()
    expect(busy.said).toEqual([])
  })

  it('drops one or two unsure words as noise', () => {
    const { subject, said, pause } = desk()

    subject.turn(turn('EndOfTurn', 'эм', 0.3))
    pause()

    expect(said).toEqual([])
  })

  it('keeps the language of the last line for a short one', () => {
    const { subject, said, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Show my meetings for tomorrow', 0.95, ['en']))
    pause()
    subject.turn(turn('EndOfTurn', 'да', 0.95, ['ru']))
    pause()

    expect(said.map((utterance) => utterance.language)).toEqual(['en', 'en'])
  })

  // ADR 0138: язык звонка задаёт первая реплика, чужая речь агенту не уходит.
  it('keeps the call language of the first line and sets aside lines in another', () => {
    const { subject, said, aside, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Открой приложение шахматы и покажи мне'))
    pause()
    subject.turn(turn('EndOfTurn', 'pony seven two e six', 0.9, ['en']))
    pause()
    subject.turn(turn('EndOfTurn', 'A massa muscular seu dez por zura', 0.9, ['pt']))
    pause()

    expect(said.map((utterance) => utterance.language)).toEqual(['ru'])
    expect(aside).toEqual(['pony seven two e six', 'A massa muscular seu dez por zura'])
  })

  // ADR 0151: прежний язык остаётся языком человека - реплика на нём уходит, ответ - на новом.
  it('switches the call language only when asked to', () => {
    const { subject, said, aside, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Покажи встречи на завтра'))
    pause()
    subject.turn(turn('EndOfTurn', 'Давай по-английски'))
    pause()
    subject.turn(turn('EndOfTurn', 'Now show me the last one', 0.95, ['en']))
    pause()
    subject.turn(turn('EndOfTurn', 'А теперь покажи почту', 0.95, ['ru']))
    pause()
    subject.turn(turn('EndOfTurn', 'Agora mostra o correio', 0.95, ['pt']))
    pause()

    expect(said).toEqual([
      { text: 'Покажи встречи на завтра', language: 'ru' },
      { text: 'Давай по-английски', language: 'en' },
      { text: 'Now show me the last one', language: 'en' },
      { text: 'А теперь покажи почту', language: 'en' },
    ])
    expect(aside).toEqual(['Agora mostra o correio'])
  })

  it('sets aside an unclear line of any length instead of sending it', () => {
    const { subject, said, aside, pause } = desk()

    subject.turn(turn('EndOfTurn', 'Покажи где здесь настройки звука', 0.4))
    pause()

    expect(said).toEqual([])
    expect(aside).toEqual(['Покажи где здесь настройки звука'])
  })

  it('keeps the call language it was given when the call comes back after a pause', () => {
    const heard: string[] = []
    const said: Utterance[] = []
    const aside: string[] = []
    const subject = new UtteranceDesk({
      mode: 'multi',
      language: 'ru',
      timer: (run) => {
        run()

        return () => undefined
      },
      now: () => 0,
      onHeard: (text) => heard.push(text),
      onUtterance: (utterance) => said.push(utterance),
      onAside: (text) => aside.push(text),
      onDropped: () => undefined,
      isAgentBusy: () => false,
    })

    subject.turn(turn('EndOfTurn', 'Te voy a decir algo', 0.95, ['es']))

    expect(said).toEqual([])
    expect(aside).toEqual(['Te voy a decir algo'])
  })

  it('flushes what waits when the call ends', () => {
    const { subject, said, timers } = desk()

    subject.turn(turn('EndOfTurn', 'Спасибо'))
    subject.flush()

    expect(said).toEqual([{ text: 'Спасибо', language: 'ru' }])
    expect(timers).toHaveLength(0)
  })
})

describe('pickLanguage', () => {
  /** Реплика владельца из звонка 2026-11-21: Flux дал ей язык pt. */
  const RUSSIAN_LINE =
    'Ok, a теперь посмотри за последние десять минут в WhatsApp были какие-нибудь сообщения?'

  it('always gives the chosen language outside multi mode', () => {
    expect(pickLanguage('ru', ['en'], 'Show me the meetings for tomorrow', null)).toBe('ru')
  })

  it('takes the words of a Russian line over the Portuguese label Flux gave it', () => {
    expect(pickLanguage('multi', ['pt'], RUSSIAN_LINE, 'ru')).toBe('ru')
    expect(pickLanguage('multi', ['pt', 'ru'], RUSSIAN_LINE, null)).toBe('ru')
  })

  it('leaves Latin lines the words do not settle to the Flux label', () => {
    expect(pickLanguage('multi', ['xx', 'es', 'en'], 'Busca los correos', 'ru')).toBe('es')
    expect(pickLanguage('multi', ['pt'], 'Procura emails novos hoje', 'ru')).toBe('pt')
  })

  it('takes clear Latin words over a wrong label', () => {
    expect(pickLanguage('multi', ['pt'], 'What is on my calendar for tomorrow?', 'ru')).toBe('en')
  })

  it('keeps the language of the last line for a short one', () => {
    expect(pickLanguage('multi', ['en'], "I'm asking.", 'ru')).toBe('ru')
  })
})

describe('judgeBargeIn', () => {
  const sentence = 'Сейчас посмотрю твой календарь на завтра'
  const spoken = { near: sentence, all: sentence }

  it('stops on a stop word at any level, even button only', () => {
    expect(judgeBargeIn('button', turn('Update', 'стоп'), spoken)).toBe('stop')
    expect(judgeBargeIn('low', turn('Update', 'Wait'), spoken)).toBe('stop')
  })

  it('does not stop for backchannel or the echo of its own words', () => {
    expect(judgeBargeIn('high', turn('Update', 'угу'), spoken)).toBe('wait')
    expect(judgeBargeIn('high', turn('Update', 'твой календарь'), spoken)).toBe('wait')
  })

  // ADR 0187: замолчать по слову человека не страшно ошибиться - агент договорит после эха.
  it('holds the answer on one sure word at the medium level and counts words by level', () => {
    expect(judgeBargeIn('high', turn('StartOfTurn', 'Нет'), spoken)).toBe('hold')
    expect(judgeBargeIn('medium', turn('Update', 'Нет', 0.6), spoken)).toBe('wait')
    expect(judgeBargeIn('medium', turn('Update', 'Нет', 0.7), spoken)).toBe('hold')
    expect(judgeBargeIn('medium', turn('Update', 'Не надо', 0.6), spoken)).toBe('hold')
    expect(judgeBargeIn('low', turn('Update', 'Не надо', 0.9), spoken)).toBe('wait')
    expect(judgeBargeIn('low', turn('Update', 'Не надо так', 0.75), spoken)).toBe('hold')
    expect(judgeBargeIn('button', turn('Update', 'Не надо так'), spoken)).toBe('ignore')
  })

  it('checks a word or two against what sounds now, a longer line against the whole echo', () => {
    const said = {
      near: 'Теперь открою настройки звука.',
      all: 'Это задача из трекера. Теперь открою настройки звука.',
    }

    // «задача» звучала раньше, а не сейчас: это человек, а не эхо.
    expect(judgeBargeIn('medium', turn('Update', 'задача'), said)).toBe('hold')
    expect(judgeBargeIn('medium', turn('Update', 'настройки'), said)).toBe('wait')
    // Длинный ход Flux тянется через фразы - сверяется со всем сказанным.
    expect(judgeBargeIn('medium', turn('Update', 'из трекера теперь открою'), said)).toBe('wait')
  })

  // ADR 0151: так человек на самом деле перебивает говорящего.
  it('stops on «стой» at any level and on a call to listen unless only the button stops', () => {
    expect(judgeBargeIn('button', turn('Update', 'Стой, стой'), spoken)).toBe('stop')
    expect(judgeBargeIn('low', turn('Update', 'Слушай'), spoken)).toBe('stop')
    expect(judgeBargeIn('low', turn('Update', 'Oye, para', 0.9, ['es']), spoken)).toBe('stop')
    expect(judgeBargeIn('button', turn('Update', 'Слушай'), spoken)).toBe('ignore')
  })
})

describe('voice words', () => {
  it('knows backchannel, stop words and echo', () => {
    expect(isBackchannel('Да-да, понятно.')).toBe(true)
    expect(isBackchannel('да покажи')).toBe(false)
    expect(hasStopWord('Подожди, не то')).toBe(true)
    expect(hasStopWord('я не говорил стоп вообще')).toBe(false)
    expect(isStopOnly('Стоп, подожди')).toBe(true)
    expect(isStopOnly('Стоп, покажи только первую')).toBe(false)
    expect(isEcho('КАЛЕНДАРЬ на', 'твой календарь на завтра')).toBe(true)
    expect(isEcho('', 'что угодно')).toBe(false)
    expect(isAddressed('Стой, стой, слушай меня')).toBe(true)
    expect(isAddressed('Escúchame un momento')).toBe(true)
    expect(isAddressed('вернись на шаг назад')).toBe(false)
  })
})

describe('UtteranceDesk: the languages of the person (ADR 0151)', () => {
  const spanish = (also: VoiceLanguage[] = []) => {
    const said: Utterance[] = []
    const aside: string[] = []
    const timers: Array<() => void> = []
    const subject = new UtteranceDesk({
      mode: 'es',
      also,
      timer: (run) => {
        timers.push(run)

        return () => undefined
      },
      now: () => 0,
      onHeard: () => undefined,
      onUtterance: (utterance) => said.push(utterance),
      onAside: (text) => aside.push(text),
      onDropped: () => undefined,
      isAgentBusy: () => false,
    })
    const line = (text: string, languages = ['ru']) => {
      subject.turn(turn('EndOfTurn', text, 0.95, languages))
      timers.shift()?.()
    }

    return { subject, said, aside, line }
  }

  it('leaves a line in another language aside until the person calls the AI in it', () => {
    const { subject, said, aside, line } = spanish()

    line('вернись на шаг назад')
    expect(aside).toEqual(['вернись на шаг назад'])

    line('Слушай, покажи ещё раз')
    line('вернись на шаг назад')

    // Отвечает ИИ на языке звонка: язык реплики - испанский.
    expect(said).toEqual([
      { text: 'Слушай, покажи ещё раз', language: 'es' },
      { text: 'вернись на шаг назад', language: 'es' },
    ])
    expect(subject.languages).toEqual(['es', 'ru'])
    expect(subject.learned).toEqual(['ru'])
  })

  it('sends a line that cut the answer in any language and keeps the languages it learned', () => {
    const { subject, said, line } = spanish()

    subject.cutsIn()
    line('нет, не туда')
    expect(said).toEqual([{ text: 'нет, не туда', language: 'es' }])

    const resumed = spanish(['ru'])

    resumed.line('а теперь покажи сумму')
    expect(resumed.said).toHaveLength(1)
  })

  it('keeps the old language of the call as the person’s after they ask for another', () => {
    const { subject, line } = spanish()

    line('Habla en ruso, por favor', ['es'])
    expect(subject.lastLanguage).toBe('ru')
    expect(subject.languages).toEqual(['ru', 'es'])
  })
})
