import type { Spoken, ShowCue } from '../voice/call/call-show'
import type { Timer } from '../voice/call/utterances'

/**
 * Звонок с экраном в разговоре, каким его видит показ (ADR 0134, 0135, 0140): id (по нему метка
 * узнаёт, что звонок тот же, - обёртку каждый раз дают новую), такт голоса (VoiceCall.speechSoFar),
 * фразы инструментов своим ходом голоса, ожидание человека, начало и конец показа, кнопки пульта.
 */
export type WalkthroughCall = {
  id: string
  speechSoFar: () => Promise<Spoken>
  /** Фраза модели из инструмента: встаёт во рот сразу за словами, что там уже есть. */
  say: (text: string) => Spoken
  /** Фраза звонка о молчании человека на вопрос. */
  cue: (cue: ShowCue) => Spoken
  /** Показ ждёт ответа или шага человека: для ушей агент не занят, тихий сигнал молчит. */
  listen: (on: boolean) => void
  /** Человек сейчас говорит. */
  hearing: () => boolean
  /** Показ начался или кончился: реплики уходят модели с пометкой показа или без неё. */
  showing: (on: boolean) => void
  /** Выключить или включить микрофон - кнопка пульта. */
  mute: (on: boolean) => void
  /** Положить трубку - кнопка пульта. Сама модель трубку не кладёт (ADR 0140). */
  hangUp: () => void
}

/**
 * Дольше этого голос не ждём: синтез завис или конечная точка молчит о проигранном - метка и
 * действие идут, а не висят вечно. Самая длинная фраза показа звучит заметно меньше.
 */
export const SPEECH_WAIT_MAX_MS = 45_000

/** Прозвучит ли фраза - но не дольше SPEECH_WAIT_MAX_MS: тогда «да». */
export const boundedSpeech = (spoken: Promise<boolean>, timer: Timer): Promise<boolean> => {
  let cancel = (): void => undefined
  const late = new Promise<boolean>((resolve) => {
    cancel = timer(() => resolve(true), SPEECH_WAIT_MAX_MS)
  })

  return Promise.race([spoken, late]).finally(cancel)
}
