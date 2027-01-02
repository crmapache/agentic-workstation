/**
 * Computer (ADR 0057, 0058): ИИ работает на компьютере человека настоящими мышью и клавиатурой по снимкам
 * экрана. Общие типы окна IDE, капсулы и главного процесса.
 */

import type { ProviderId } from './providers'
import type { VoiceCallState } from './voice'

/** Разрешения macOS, без которых Computer не работает. */
export type ComputerPermission = 'accessibility' | 'screen'

/**
 * Готов ли компьютер к работе ИИ: работает ли Computer на этой системе (мак и Windows), нужны ли
 * ей разрешения (только маку) и выданы ли они - «Универсальный доступ» (мышь и клавиатура) и
 * «Запись экрана» (снимки). Windows разрешений не спрашивает - оба поля там true.
 */
export type ComputerState = {
  supported: boolean
  needsPermissions: boolean
  accessibility: boolean
  screen: boolean
}

/** Действие руки ИИ - инструмент сервера Computer. */
export type ComputerActionKind =
  | 'screenshot'
  | 'zoom'
  | 'click'
  | 'move'
  | 'drag'
  | 'scroll'
  | 'type'
  | 'key'
  | 'open_app'
  | 'attach_file'
  | 'send'

/**
 * Что ИИ делает или говорит сейчас - строка капсулы. intent - его слова о шаге, который идёт
 * (необязательное поле каждого инструмента); action - тот же шаг без его слов: окно называет
 * действие само, detail - клавиши, приложение, направление; said - последняя законченная фраза
 * его ответа в разговоре между шагами.
 */
export type CapsuleActivity =
  | { kind: 'intent'; text: string }
  | { kind: 'action'; action: ComputerActionKind; detail: string }
  | { kind: 'said'; text: string }

/**
 * Чего ждёт от человека разговор, держащий компьютер (ADR 0159): ответа на вопрос, разрешения на
 * вызов или решения по плану. text - короткая метка вопроса, а без неё сам вопрос; у разрешения -
 * что разрешить; у плана - пусто. at - когда он встал на вопросе: от этого момента дышит свет.
 */
export type CapsuleAsk = { kind: 'question' | 'permission' | 'plan'; text: string; at: number }

/**
 * Вопрос хранилища к разговору, который держит компьютер (ADR 0173): подставить секрет туда, где
 * модель может его увидеть, или по доступу записи «спрашивать». text - запись и поле; remember -
 * можно ли ответить «в этом чате»; at - когда встал. Отвечают кнопками капсулы: капсула фокус не
 * берёт, и клавиатура остаётся в приложении, куда ИИ печатает.
 */
export type CapsuleSecret = { text: string; remember: boolean; at: number }

/**
 * ИИ просит экран (ADR 0322): до ответа он не трогает ни мышь, ни окна. step - зачем: слова модели о
 * работе, а без них - первое действие. startsAt - когда начнёт сам, если человека нет за
 * компьютером (null - человек здесь, ждёт ответа); isCompact - ответа нет, капсула сжалась, чтобы не
 * закрывать то, с чем человек работает.
 */
export type CapsulePermit = {
  step: Exclude<CapsuleActivity, { kind: 'said' }>
  at: number
  startsAt: number | null
  isCompact: boolean
}

/**
 * Чья работа на экране (ADR 0253): провайдер (null - процесс не назвался) и проект - имя, как во
 * вкладке, home - это дом IDE, его имя окно пишет своим словом.
 */
export type CapsuleOwner = {
  provider: ProviderId | null
  project: { name: string; home: boolean }
}

/** Звонок с компьютера в капсуле (ADR 0150): что он делает и выключен ли микрофон. */
export type CapsuleCall = { state: VoiceCallState; muted: boolean }

/**
 * Капсула внизу экрана, пока ИИ занимает экран (ADR 0253) или просит его (permit, ADR 0322): чья это
 * работа (owner; null - не узнать), что он делает - действует, думает между действиями, ждёт, пока
 * человек отпустит мышь (held), стоит на паузе человека - и строкой, что именно (activity; null - сказать нечего, только состояние словом). ask - разговор ждёт человека (ADR 0159): капсула говорит это вместо
 * «думает» и даёт кнопку к чату. null вместо капсулы - экран свободен. call - идёт звонок с
 * компьютера в этом разговоре (ADR 0150): капсула - его кнопки, пауза звонка и микрофон, без Stop;
 * в звонке с экраном она стоит и без работы ИИ, пока виден пульт звонка.
 */
export type CapsuleView = {
  owner: CapsuleOwner | null
  state: 'working' | 'ready' | 'held' | 'paused'
  activity: CapsuleActivity | null
  ask: CapsuleAsk | null
  call: CapsuleCall | null
  /** Вопрос хранилища (ADR 0173): главнее строки и вопроса разговора, пока не отвечен. */
  secret?: CapsuleSecret | null | undefined
  /** ИИ просит экран (ADR 0322): главнее всего остального, пока не отвечено. */
  permit?: CapsulePermit | null | undefined
}

/**
 * Кнопки капсулы: пауза, остановка, в звонке (ADR 0150) - микрофон, у вопроса (ADR 0159) - к
 * чату, где ждут ответа, у вопроса хранилища (ADR 0173) - разрешить раз, в этом чате, отказать, у
 * просьбы об экране (ADR 0322) - начать или не сейчас.
 */
export type CapsuleAction =
  | 'pause'
  | 'resume'
  | 'stop'
  | 'mute'
  | 'unmute'
  | 'chat'
  | 'allowOnce'
  | 'allowChat'
  | 'deny'
  | 'start'
  | 'notNow'

/**
 * Чего ждёт вызов Computer Use, пока капсула стоит (ADR 0322): ответа на просьбу об экране или пока
 * человек отпустит мышь. Окну IDE - строкой у идущего вызова в чате; не ждёт - null.
 */
export type ComputerWait = 'permit' | 'person'

/** Чего ждёт вызов по капсуле. */
export const computerWaitOf = (view: CapsuleView | null): ComputerWait | null => {
  if (view?.permit) return 'permit'

  return view?.state === 'held' ? 'person' : null
}

/** Имя сервера Computer: тип в начале - правило коннекторов (ADR 0028). */
export const COMPUTER_SERVER_NAME = 'computer'
