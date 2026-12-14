import type { Spoken, ShowCue } from '../voice/call/call-show'
import type { Timer } from '../voice/call/utterances'
import type { VoiceCall } from '../voice/call/voice-call'

/**
 * Звонок с экраном в разговоре, каким его видит показ (ADR 0134, 0135, 0140): id (по нему метка
 * узнаёт, что звонок тот же, - обёртку каждый раз дают новую), такт голоса (VoiceCall.speechSoFar),
 * фразы инструментов своим ходом голоса, ожидание человека, начало и конец показа, пауза звонка
 * (ADR 0150) и трубка на пульте.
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
  /**
   * Звонок сейчас не слышит человека: пауза или выключенный микрофон (ADR 0150). Его молчание тогда
   * не ответ - «молчание значит да» не считается.
   */
  deaf: () => boolean
  /** Звонок на паузе (ADR 0150): ИИ ничего не делает на экране, сроки ожидания стоят. */
  paused: () => boolean
  /** Звонок не на паузе: сразу, с продолжения или с концом звонка. */
  live: () => Promise<void>
  /** Показ начался или кончился: реплики уходят модели с пометкой показа или без неё. */
  showing: (on: boolean) => void
  /** Положить трубку - кнопка пульта. Сама модель трубку не кладёт (ADR 0140). */
  hangUp: () => void
}

/** Что показу нужно от настоящего звонка: вид, голос показа, продолжение и трубка. */
type ShowableCall = Pick<VoiceCall, 'view' | 'show' | 'live' | 'end'>

/**
 * Настоящий звонок - звонком, каким его видит показ. Вид читается на каждом вопросе: пауза и
 * микрофон меняются посреди показа. Не слышит человека - пауза или выключенный микрофон
 * (ADR 0150), а пауза - только пауза: выключенный микрофон сроки ожидания не останавливает.
 */
export const walkthroughCallOf = (call: ShowableCall): WalkthroughCall => ({
  id: call.view.id,
  speechSoFar: () => call.show.speechSoFar(),
  say: (text) => call.show.say(text),
  cue: (cue) => call.show.cue(cue),
  listen: (on) => call.show.listen(on),
  hearing: () => call.show.hearing(),
  deaf: () => {
    const { state, muted } = call.view

    return state === 'paused' || muted
  },
  paused: () => call.view.state === 'paused',
  live: () => call.live(),
  showing: (on) => call.show.showing(on),
  hangUp: () => call.end('hangup'),
})

/**
 * Дольше этого голос не ждём: синтез завис или конечная точка молчит о проигранном - метка и
 * действие идут, а не висят вечно. Самая длинная фраза показа звучит заметно меньше.
 */
export const SPEECH_WAIT_MAX_MS = 45_000

/** Шаг, которым считается срок ожидания голоса: пауза звонка в него не входит. */
const SPEECH_TICK_MS = 1000

/**
 * Прозвучит ли фраза - но не дольше SPEECH_WAIT_MAX_MS звучащего звонка: тогда «да». Время на
 * паузе (ADR 0150) не считается, ни целиком, ни кусками: после продолжения рот повторяет
 * оборванное, и метка с действием ждут его, а не встают раньше слов.
 */
export const boundedSpeech = (
  spoken: Promise<boolean>,
  timer: Timer,
  call: Pick<WalkthroughCall, 'paused'>,
): Promise<boolean> => {
  let cancel = (): void => undefined
  let liveMs = 0
  const late = new Promise<boolean>((resolve) => {
    const tick = () => {
      cancel = timer(() => {
        if (!call.paused()) liveMs += SPEECH_TICK_MS

        if (liveMs >= SPEECH_WAIT_MAX_MS) resolve(true)
        else tick()
      }, SPEECH_TICK_MS)
    }

    tick()
  })

  return Promise.race([spoken, late]).finally(() => cancel())
}
