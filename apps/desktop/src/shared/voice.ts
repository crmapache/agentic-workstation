import type { PermissionMode } from './conversation'
import { PERMISSION_MODES } from './conversation'
import type { ProviderId } from './providers'
import { isProviderId } from './providers'
import { VOICE_CATALOG } from './voice-catalog'

/**
 * Голосовой режим (ADR 0104, 0140): живой разговор с агентом IDE голосом - из поля ввода чата или с
 * телефона. Речь распознаёт и озвучивает Deepgram (Flux STT и Flux TTS) из главного процесса,
 * думает разговор панели: из окна - тот чат, где нажат микрофон, с телефона - новый чат в Home.
 */

/**
 * Языки Flux STT Multilingual (`flux-general-multi`). Flux TTS говорит на большем числе, но
 * числа и даты нормализует только на этих: шире список не делаем.
 */
export const VOICE_LANGUAGES = ['en', 'es', 'fr', 'de', 'hi', 'ru', 'pt', 'ja', 'it', 'nl'] as const

export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]

export const isVoiceLanguage = (value: unknown): value is VoiceLanguage =>
  typeof value === 'string' && (VOICE_LANGUAGES as readonly string[]).includes(value)

/** Реплика, сказанная голосом: на каком языке. Лента ставит у неё значок микрофона. */
export type VoiceMark = { lang: VoiceLanguage }

/**
 * Голосовая реплика в отправку: язык и что человек успел услышать из ответа, который перебил, -
 * модели в скрытую пометку (agents/conversation/voice-note.ts).
 */
export type VoiceOutgoing = VoiceMark & {
  heard?: string | null | undefined
  /**
   * Экран в звонке (ADR 0140): ready - модель может показывать на экране, если её попросят;
   * showing - показ идёт. Нет - звонок без экрана (с телефона или без коннектора Walkthrough).
   */
  screen?: VoiceScreen | undefined
  /** Сколько пометок человек нарисовал на экране к этой реплике (ADR 0135): модели их смотреть. */
  drawn?: number | undefined
  /**
   * Реплика продолжает прошлую (ADR 0187): человек замолчал, реплика ушла, а он договорил мысль до
   * ответа модели - её ход остановлен, отвечать надо на обе вместе.
   */
  continues?: boolean | undefined
}

/** Мультиязык - язык ответа по последней реплике; язык - всегда он, что бы ни сказал человек. */
export type VoiceLanguageMode = 'multi' | VoiceLanguage

/**
 * Насколько легко голос перебивает агента (spec, «Перебивание»): high - любое слово, medium -
 * два слова или одно уверенное, low - три слова средней уверенности, button - только кнопка
 * «Стоп». Слова «стоп», «хватит» останавливают на любом уровне.
 */
export type VoiceBargeIn = 'high' | 'medium' | 'low' | 'button'

export const VOICE_BARGE_INS: readonly VoiceBargeIn[] = ['high', 'medium', 'low', 'button']

/** Где обрабатывает Deepgram: api.deepgram.com или api.eu.deepgram.com. */
export type VoiceRegion = 'global' | 'eu'

/**
 * Микрофон звонка из окна (ADR 0154): id входа Chromium и его имя. Id меняется, когда устройство
 * переподключили или сбросили права, - тогда вход находится по имени.
 */
export type VoiceMicrophone = { id: string; label: string }

/** Длиннее этого id и имя входа не бывают: с диска и из окна - только такие. */
const MICROPHONE_FIELD_MAX = 512

export type VoiceSettings = {
  enabled: boolean
  languageMode: VoiceLanguageMode
  /**
   * Языки человека - подсказка Flux (`language_hint`) при любом режиме (ADR 0151): у выбранного
   * языка - после него. Пусто - в мультирежиме все десять, у выбранного языка - только он.
   */
  expected: VoiceLanguage[]
  /** Голос Flux TTS на каждый язык. */
  voices: Record<VoiceLanguage, string>
  speed: number
  bargeIn: VoiceBargeIn
  /**
   * Режим разрешений звонка с телефона - его новый чат в Home. Распознавание иногда ошибается, а
   * Home - широкая папка: по умолчанию спрашивать перед записью и командами. Звонок из окна идёт в
   * открытом чате с его режимом.
   */
  permissionMode: PermissionMode
  /** Чья панель думает за звонок с телефона; звонок из окна - панель того чата. */
  provider: ProviderId
  region: VoiceRegion
  /** Тихий сигнал «я ещё тут», пока агент долго работает молча. */
  stillHere: boolean
  /**
   * Чем слушает звонок из окна (ADR 0154); null - системный вход. Не подключён - звонок идёт
   * через системный, а вернётся вход - переходит на него. Звонок с телефона слушает телефон.
   */
  microphone: VoiceMicrophone | null
}

export const VOICE_SPEED_MIN = 0.5
export const VOICE_SPEED_MAX = 1.5
export const VOICE_SPEED_STEP = 0.05

/**
 * Голоса по умолчанию. Четыре выбрал владелец на слух (2026-11-14): прочие русские ему не
 * понравились. Остальным языкам - первый рекомендованный голос каталога.
 */
const CHOSEN_VOICES: Partial<Record<VoiceLanguage, string>> = {
  ru: 'flux-olga-ru',
  es: 'flux-carmen-es',
  en: 'flux-paige-en',
  pt: 'flux-mariana-pt',
}

const firstVoice = (language: VoiceLanguage): string =>
  CHOSEN_VOICES[language] ?? VOICE_CATALOG[language][0]?.model ?? `flux-unknown-${language}`

export const DEFAULT_VOICES = Object.fromEntries(
  VOICE_LANGUAGES.map((language) => [language, firstVoice(language)]),
) as Record<VoiceLanguage, string>

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  enabled: false,
  languageMode: 'multi',
  expected: ['ru', 'en', 'es', 'pt'],
  voices: DEFAULT_VOICES,
  speed: 1,
  bargeIn: 'medium',
  permissionMode: 'default',
  provider: 'claude',
  region: 'global',
  stillHere: true,
  microphone: null,
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Голос этого языка из каталога; чужой или выдуманный - голос по умолчанию. */
const parseVoice = (language: VoiceLanguage, value: unknown): string =>
  VOICE_CATALOG[language].some((voice) => voice.model === value)
    ? (value as string)
    : DEFAULT_VOICES[language]

/** Микрофон с диска или из окна: без id или с чужими полями - системный вход. */
const parseMicrophone = (value: unknown): VoiceMicrophone | null => {
  if (!isRecord(value)) return null

  const { id, label } = value
  const isField = (field: unknown): field is string =>
    typeof field === 'string' && field.length <= MICROPHONE_FIELD_MAX

  return isField(id) && id !== '' && isField(label) ? { id, label } : null
}

/** Скорость Flux TTS: 0.5-1.5 шагом 0.05, иначе Configure отвечает отказом. */
export const clampVoiceSpeed = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_VOICE_SETTINGS.speed

  const clamped = Math.min(VOICE_SPEED_MAX, Math.max(VOICE_SPEED_MIN, value))

  return Math.round(clamped / VOICE_SPEED_STEP) * VOICE_SPEED_STEP
}

/**
 * Настройки с диска или из окна: негодное поле - умолчание, а не ошибка; чужое поле (например,
 * walkthroughEffort до ADR 0140) - отбрасывается.
 */
export const parseVoiceSettings = (value: unknown): VoiceSettings => {
  const raw = isRecord(value) ? value : {}
  const voices = isRecord(raw['voices']) ? raw['voices'] : {}
  const expected = Array.isArray(raw['expected'])
    ? [...new Set(raw['expected'].filter(isVoiceLanguage))]
    : DEFAULT_VOICE_SETTINGS.expected
  const mode = raw['languageMode']

  return {
    enabled: raw['enabled'] === true,
    languageMode: mode === 'multi' || isVoiceLanguage(mode) ? mode : 'multi',
    expected,
    voices: Object.fromEntries(
      VOICE_LANGUAGES.map((language) => [language, parseVoice(language, voices[language])]),
    ) as Record<VoiceLanguage, string>,
    speed: clampVoiceSpeed(raw['speed']),
    bargeIn: VOICE_BARGE_INS.find((level) => level === raw['bargeIn']) ?? 'medium',
    permissionMode:
      PERMISSION_MODES.find((mode) => mode === raw['permissionMode']) ??
      DEFAULT_VOICE_SETTINGS.permissionMode,
    provider: isProviderId(raw['provider']) ? raw['provider'] : 'claude',
    region: raw['region'] === 'eu' ? 'eu' : 'global',
    stillHere: raw['stillHere'] !== false,
    microphone: parseMicrophone(raw['microphone']),
  }
}

/** Почему кнопка голоса неактивна: режим выключен в настройках или нет ключа Deepgram. */
export type VoiceUnavailable = 'off' | 'noKey'

export type VoiceCapability = { available: true } | { available: false; reason: VoiceUnavailable }

/** Что окну о голосовом режиме: настройки, есть ли ключ (только хвост) и можно ли звонить. */
export type VoiceView = {
  settings: VoiceSettings
  key: { saved: boolean; hint: string | null }
  capability: VoiceCapability
  /** Звонок, который идёт сейчас; null - нет. */
  call: VoiceCallView | null
}

/**
 * Почему звонок не начался: голос недоступен, уже идёт другой звонок, нет панели провайдера,
 * macOS не дала микрофон, разговор не открылся.
 */
export type VoiceStartRefusal = VoiceUnavailable | 'busy' | 'noProvider' | 'microphone' | 'failed'

export type VoiceStartOutcome =
  { ok: true; call: VoiceCallView } | { ok: false; reason: VoiceStartRefusal }

/**
 * Почему ключ не сохранён: не похож на ключ (пробелы, лишние знаки - так в подпротокол WebSocket
 * не встанет) или связки ключей системы нет, а открытым ключ не пишется.
 */
export type VoiceKeyRefusal = 'malformed' | 'noKeychain'

export type VoiceSetKeyOutcome =
  { ok: true; view: VoiceView } | { ok: false; reason: VoiceKeyRefusal }

/**
 * Годен ли ключ по виду: знаки токена HTTP (RFC 7230) - ключ уходит подпротоколом WebSocket.
 * У Deepgram это 40 шестнадцатеричных знаков, но других обещаний он не даёт.
 */
export const isVoiceKeyShape = (key: string): boolean =>
  /^[A-Za-z0-9!#$%&'*+.^_`|~-]{16,512}$/.test(key)

/** Ответ проверки ключа: годен, отвергнут Deepgram, Deepgram не ответил. */
export type VoiceKeyCheck = 'ok' | 'invalid' | 'unreachable'

/**
 * Состояние звонка: соединение, слушаю, думаю, выполняю (инструмент), говорю,
 * переподключаюсь, пауза (телефон заблокирован или ушёл в другое приложение).
 */
export type VoiceCallState =
  'connecting' | 'listening' | 'thinking' | 'working' | 'speaking' | 'reconnecting' | 'paused'

/** Откуда звонок: из панели IDE или с телефона. */
export type VoiceOrigin = 'desktop' | 'phone'

/**
 * Экран в звонке (ADR 0140): ready - модель покажет на экране, если её попросят, showing - показ
 * идёт. Звонок только голосом (с телефона, или в проекте не готов Walkthrough) экрана не имеет.
 */
export type VoiceScreen = 'ready' | 'showing'

/**
 * Звонок из поля ввода чата (ADR 0140): в этом разговоре панели провайдера, а пустая вкладка без
 * разговора - в новом разговоре проекта.
 */
export type VoiceStart = {
  provider: ProviderId
  projectPath: string
  conversationId: string | null
}

/**
 * Чем кончился звонок: положили трубку, потеряли связь дольше тайм-аута, долгая тишина, показ
 * кончился и человек промолчал (ADR 0151), ключ отвергнут, Deepgram не отвечает, разговор
 * закрыли, IDE закрывается.
 */
export type VoiceCallEnd =
  | 'hangup'
  | 'lostLine'
  | 'silence'
  | 'showDone'
  | 'keyRejected'
  | 'deepgram'
  | 'conversationGone'
  | 'shutdown'

export type VoiceCallView = {
  id: string
  conversationId: string
  provider: ProviderId
  origin: VoiceOrigin
  /** Экран в звонке (ADR 0140); null - звонок только голосом. */
  screen: VoiceScreen | null
  state: VoiceCallState
  /** Имя инструмента, пока агент работает (state working); иначе null. */
  tool: string | null
  /** Живой текст реплики человека, пока он говорит; пусто - не говорит. */
  heard: string
  muted: boolean
  /** Язык последней реплики (мультирежим) или выбранный. */
  language: VoiceLanguage | null
  /** Агент работает (ход идёт), что бы ни делал звонок: положили трубку - пуш, когда доделает. */
  agentBusy: boolean
  startedAt: number
}

/** Частоты звука: микрофон - как советует Deepgram для Flux, ответ - родная частота голосов. */
export const VOICE_MIC_RATE = 16000
export const VOICE_PLAY_RATE = 24000
/** Кадр микрофона - 80 мс (1280 отсчётов, 2560 байт PCM16): размер, который советует Flux. */
export const VOICE_FRAME_MS = 80

/**
 * Сигнал звонка тому, кто играет звук и пишет микрофон (окно IDE или телефон). Звук ответа идёт
 * отдельно - кадрами PCM16.
 */
export type VoiceCue =
  | { kind: 'state'; call: VoiceCallView }
  | { kind: 'transcript'; role: 'me' | 'agent'; text: string; final: boolean }
  /** Приглушить ответ (level 0.2) или вернуть (1): человек, кажется, заговорил. */
  | { kind: 'duck'; level: number }
  /**
   * Человек перебил: выкинуть всё непроигранное и кадры прежних эпох, которые ещё летят;
   * проигранное считать заново с эпохи epoch.
   */
  | { kind: 'stopPlayback'; epoch: number }
  /** Тихий сигнал «я ещё тут»: агент долго работает молча. */
  | { kind: 'tone' }
  | { kind: 'ended'; reason: VoiceCallEnd; conversationId: string }
