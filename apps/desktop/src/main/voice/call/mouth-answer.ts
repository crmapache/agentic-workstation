import type { VoiceLanguage } from '@shared/voice'

import type { SampleRequest } from '../voice-samples'
import { SentenceFeed } from '../speech/sentence-feed'

/** Ответ, который прозвучал целиком: его звук годится кнопке «Прочитать вслух». */
export type SpokenAnswer = SampleRequest & { pcm: Uint8Array }

/** Ответ агента в озвучке: один элемент ленты - один ход синтеза. */
export type Answer = {
  itemId: string
  /** Голос ответа; null - язык текста ещё не ясен, законченные фразы ждут в waiting. */
  voice: string | null
  language: VoiceLanguage | null
  feed: SentenceFeed
  /** Законченные фразы, которые ждут голоса (или конца паузы звонка). */
  waiting: string[]
  /** Фразы, ушедшие в синтез, по порядку: с какой из них продолжить после паузы. */
  sent: string[]
  /** Текст ответа кончился: синтезу сказан конец хода (или скажут с продолжения). */
  closed: boolean
  started: boolean
  done: boolean
  /** Место в сессии синтеза, где ответ начался (Interrupt считает от начала сессии). */
  sessionStart: number
  /** Где в потоке эпохи начался звук ответа и сколько его. */
  streamStart: number
  audioMs: number
  /**
   * Звук ответа целиком - в запас «Прочитать вслух» (ADR 0106); null - не копить: фраза звонка,
   * скорость сменили посреди ответа или его оборвала пауза.
   */
  pcm: Buffer[] | null
  speed: number
  /**
   * Фраза самого звонка («понял», «ты ещё тут?», что показ идёт дальше), а не ответ модели: её звук
   * не значит, что модель ответила на реплику (ADR 0187).
   */
  own: boolean
}

/**
 * Сколько звука в конце ответа можно не доиграть, а он всё равно дослушан: конечная точка
 * сообщает проигранное с округлением.
 */
export const HEARD_SLACK_MS = 50

export const newAnswer = (itemId: string, speed: number, own = false): Answer => ({
  itemId,
  own,
  voice: null,
  language: null,
  feed: new SentenceFeed(),
  waiting: [],
  sent: [],
  closed: false,
  started: false,
  done: false,
  sessionStart: 0,
  streamStart: 0,
  audioMs: 0,
  pcm: null,
  speed,
})

/**
 * Ответ синтезирован целиком: его звук - в запас чтения вслух (ADR 0106), если годится; копилка
 * звука ответа освобождается в любом случае.
 */
export const spokenOf = (answer: Answer): SpokenAnswer | null => {
  const { pcm, language, voice, speed } = answer
  const said = answer.sent.join(' ')

  answer.pcm = null

  if (!pcm || pcm.length === 0 || !language || !voice || !said) return null

  return { language, voice, speed, text: said, pcm: Buffer.concat(pcm) }
}

const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean)

/**
 * Начало сказанного, которое прозвучало, по доле проигранного: Deepgram уже не оборвать (весь
 * звук хода у нас), и что человек услышал, считаем сами - словами, не буквами.
 */
export const heardPart = (said: string, ratio: number): string => {
  const words = wordsOf(said)

  return words.slice(0, Math.round(words.length * Math.min(1, Math.max(0, ratio)))).join(' ')
}

/**
 * Ответ, который человек слышит сейчас: тот, до чьего звука дошла конечная точка и не прошла его, а
 * нет такого - первый начатый; ничего не звучит - null.
 */
export const audibleAnswer = (answers: readonly Answer[], playedMs: number): Answer | null =>
  answers.find((answer) => answer.started && playedMs < answer.streamStart + answer.audioMs) ??
  answers.find((answer) => answer.started) ??
  null

/**
 * Что человек успел услышать из ответа, по доле проигранного. У ответа, чей синтез ещё идёт, доля
 * считается от пришедшего звука: синтез быстрее речи, и звук почти всегда догнал отправленные фразы.
 */
export const heardOf = (answer: Answer, playedMs: number): string =>
  heardPart(answer.sent.join(' '), (playedMs - answer.streamStart) / Math.max(1, answer.audioMs))

/** С какого предложения продолжить: того, в котором стоит первое неуслышанное слово. */
export const sentenceAt = (sentences: readonly string[], ratio: number): number => {
  const counts = sentences.map((sentence) => wordsOf(sentence).length)
  const total = counts.reduce((sum, count) => sum + count, 0)
  let heard = Math.floor(total * Math.min(1, Math.max(0, ratio)))

  for (const [index, count] of counts.entries()) {
    if (heard < count) return index

    heard -= count
  }

  return sentences.length
}

/**
 * Пауза звонка (ADR 0150): ответ возвращается к началу предложения, на котором его оборвали, - с
 * продолжения оно звучит заново целиком, как повторяет человек после паузы. Синтез ответа ещё
 * шёл - сколько у него звука всего, неизвестно, и он звучит с начала: лучше повторить, чем
 * пропустить. Дослушан целиком - null.
 */
export const rewind = (answer: Answer, playedMs: number): Answer | null => {
  const heardMs = playedMs - answer.streamStart
  const isWhole = answer.started && answer.done

  if (isWhole && heardMs >= answer.audioMs - HEARD_SLACK_MS) return null

  const from = isWhole ? sentenceAt(answer.sent, heardMs / Math.max(1, answer.audioMs)) : 0

  return {
    ...answer,
    waiting: [...answer.sent.slice(from), ...answer.waiting],
    sent: [],
    started: false,
    done: false,
    sessionStart: 0,
    streamStart: 0,
    audioMs: 0,
    pcm: null,
  }
}
