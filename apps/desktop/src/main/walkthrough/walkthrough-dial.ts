import type { ProviderId } from '@shared/providers'
import type { VoiceView, VoiceStart, VoiceStartOutcome, VoiceStartRefusal } from '@shared/voice'

import { callStartedNote } from '../agents/conversation/voice-note'

/**
 * Звонок с экраном, который начинает модель по скиллу walkthrough (ADR 0142): человек написал
 * «/walkthrough что показать», модель зовёт инструмент start сервера walkthrough. Голос
 * поднимается после коннекторов, поэтому ручку ставит связка показа (walkthrough-wiring.ts); до
 * того - null.
 */
export type WalkthroughDial = { start: ((conversationId: string) => Promise<string>) | null }

/** Чем звонок поднимается: те же проверки и тот же звонок, что у кнопки звонка в поле ввода. */
export type DialPorts = {
  /** Чья вкладка: провайдер и проект; не вкладка панели (сценарий, задание) - null. */
  ownerOf: (conversationId: string) => { provider: ProviderId; projectPath: string } | null
  /** Готов ли в проекте показ: Walkthrough, Computer Use и Browser видны ему. */
  isReady: (projectPath: string) => boolean
  /** Голос сейчас: включён ли, есть ли ключ, какой звонок идёт. */
  voice: () => Pick<VoiceView, 'capability' | 'call'>
  /** Дала ли система микрофон (на macOS спрашивает своим окном в первый раз). */
  microphone: () => Promise<boolean>
  start: (request: VoiceStart) => Promise<VoiceStartOutcome>
}

/** Почему звонок не встал - словами для модели: она перескажет человеку, что сделать. */
const REFUSALS: Record<VoiceStartRefusal, string> = {
  off: 'Voice mode is off. Tell the user to turn it on in Settings → Voice (it needs a Deepgram key) and run /walkthrough again.',
  noKey:
    'Voice mode has no Deepgram key. Tell the user to add one in Settings → Voice and run /walkthrough again.',
  busy: 'Another voice call is going on (maybe from the phone). Tell the user to hang it up and run /walkthrough again.',
  noProvider: 'The chat panel is not ready for a call. Tell the user to try again in a moment.',
  microphone:
    'macOS did not give Agentic Workstation the microphone. Tell the user to allow it in System Settings → Privacy & Security → Microphone and run /walkthrough again.',
  failed:
    'The voice call did not start (the speech service did not answer). Tell the user to try again.',
}

const NOT_A_CHAT =
  'This is not a chat the user sees (a scenario or a scheduled task): a walkthrough runs only in a chat of the IDE panel. Do not try again.'

const VOICE_ONLY =
  'A voice call without the screen is going on in this chat (it started before Walkthrough was ready). Tell the user to hang it up and run /walkthrough again.'

/**
 * Можно ли звонить, по виду голоса - до вопроса о микрофоне: человек с выключенным голосом не
 * должен видеть окно macOS ради отказа. Звонок в этом же разговоре решён раньше.
 */
const refusalOf = (voice: Pick<VoiceView, 'capability' | 'call'>): VoiceStartRefusal | null => {
  if (!voice.capability.available) return voice.capability.reason

  return voice.call ? 'busy' : null
}

const NOT_READY =
  'Walkthrough is not ready in this project: it needs the Walkthrough, Computer Use and Browser connectors on for it (Connectors view). Tell the user, do not try again.'

/**
 * Поднять звонок с экраном в разговоре conversationId - как кнопка звонка в поле ввода, только по слову
 * модели: та же проверка микрофона, тот же старт голоса. Ответ - что дальше, для модели.
 */
export const dialWalkthrough = async (
  conversationId: string,
  ports: DialPorts,
): Promise<string> => {
  const owner = ports.ownerOf(conversationId)

  if (!owner) return NOT_A_CHAT
  if (!ports.isReady(owner.projectPath)) return NOT_READY

  const voice = ports.voice()

  if (voice.call?.conversationId === conversationId) {
    return voice.call.screen ? callStartedNote() : VOICE_ONLY
  }

  const refusal = refusalOf(voice)

  if (refusal) return REFUSALS[refusal]
  if (!(await ports.microphone())) return REFUSALS.microphone

  const outcome = await ports.start({ ...owner, conversationId })

  return outcome.ok ? callStartedNote() : REFUSALS[outcome.reason]
}
