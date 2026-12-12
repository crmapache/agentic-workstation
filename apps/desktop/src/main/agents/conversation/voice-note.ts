import type { VoiceMark, VoiceLanguage, VoiceOutgoing } from '@shared/voice'
import { isVoiceLanguage } from '@shared/voice'

/**
 * Скрытая пометка к реплике, сказанной голосом (ADR 0104): как говорить, пока идёт звонок.
 * Едет к каждой голосовой реплике, а не в системный промпт: CLI читает промпт только при
 * запуске, а пометка снимается сама - звонок кончился, пометок нет, и агент снова пишет
 * подробно. Одна форма у всех провайдеров; тег <system-reminder> лента, имя вкладки и поиск
 * Claude уже вырезают из слов человека.
 */

const LANGUAGE_NAMES: Record<VoiceLanguage, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  hi: 'Hindi',
  ru: 'Russian',
  pt: 'Portuguese',
  ja: 'Japanese',
  it: 'Italian',
  nl: 'Dutch',
}

const OPENING = '<system-reminder>\nVoice call:'
const CLOSING = '</system-reminder>'

/** Сколько прозвучавшего ответа пересказать модели: хвост длиннее - лишние токены. */
const HEARD_MAX = 400

/**
 * Как писать для синтеза (ADR 0141): разметки ударений и интонации у Flux нет, слышно только
 * сам текст. Знаки - паузы и интонация; сокращения и значки синтез читает мусором («+» -
 * «плюс», «т. к.» - «Тошка»), часть их фильтр раскрывает сам (speech/abbreviations.ts).
 */
const FOR_THE_EAR =
  '- Write for the ear: end each sentence with a period, a question as its own sentence with a question mark, a comma where you would pause. No abbreviations, symbols (→ ≈ ~ / +) or brackets: say the words.'

/** Без «ё» синтез сам угадывает «все» или «всё» и может ошибиться; с «ё» угадывать нечего (ADR 0141). */
const RUSSIAN_YO = '- Write ё wherever it belongs (всё, её, ещё, идёт).'

/** Звонок с экраном, показа ещё нет (ADR 0140): модель может начать его, когда попросят. */
const CAN_SHOW =
  "- You can also show things on the user's screen: when they ask you to show, explain on the screen or walk them through something, start showing with the walkthrough tools (highlight or show) and follow the walkthrough server rules. When the showing is done, call its finish and wrap up in a sentence or two: the call goes on while the user talks, and the IDE hangs up after 5 seconds of their silence."

/** Показ идёт (ADR 0134, 0135): правила показа и его конец. */
const SHOWING =
  "- Walkthrough: you are showing things on the user's screen. Follow the rules of the walkthrough server: highlight with its tools, look and act with Computer Use, ask questions only with its ask tool, speak in short plain sentences, no Markdown. When the showing is done, call its finish and wrap up in a sentence or two: the call goes on while the user talks, and the IDE hangs up after 5 seconds of their silence."

/**
 * Текст пометки. heard - что человек успел услышать из прошлого ответа, когда перебил его:
 * без этого модель считала бы, что он слышал всё. screen - экран в звонке (ADR 0140): ready -
 * модель может показать на экране, если человек попросит; showing - показ идёт, говорить там
 * приходится больше, чем 1-3 фразы, а как показывать - в пояснении сервера Walkthrough; вопрос -
 * только его инструментом ask, иначе молчание человека некому считать (ADR 0135). Трубку модель
 * не кладёт: конец показа (finish) звонок не кончает. drawn - сколько пометок человек нарисовал к
 * этой реплике. continues - реплика договаривает прошлую (ADR 0187): ход модели над прошлой
 * остановлен, и без пометки она ответила бы на обрывок мысли.
 */
export const voiceNote = ({ lang, heard, screen, drawn, continues }: VoiceOutgoing): string => {
  const name = LANGUAGE_NAMES[lang]
  const showing = screen === 'showing'
  const lines = [
    `${OPENING} the user said this out loud (language: ${lang}) and hears your reply read aloud.`,
    `- Reply in ${name}, whatever language the rest of this chat is in.`,
    showing ? SHOWING : '- Keep it short: 1-3 sentences of plain spoken language, no Markdown.',
    FOR_THE_EAR,
    ...(lang === 'ru' ? [RUSSIAN_YO] : []),
    ...(screen === 'ready' ? [CAN_SHOW] : []),
    '- Do not read out code, file paths, tables or links: put them in the chat and say that the details are in the chat.',
    showing
      ? '- Start every reply with one short sentence of what you are about to do, before any tool call: the user is looking at another app and waits for your voice.'
      : '- Before long work, say in one short sentence what you are about to do.',
    '- If the words look like a speech recognition mistake, do not ask the user to repeat: go on with what you were doing, they repeat it if it mattered.',
  ]

  if (drawn) {
    lines.push(
      `- While talking, the user drew ${drawn === 1 ? 'a mark' : `${drawn} marks`} on the screen: call the walkthrough tool user_marks to see what they point at before you answer.`,
    )
  }

  if (continues) {
    lines.push(
      "- These words continue the user's previous message: they paused and went on before you answered. Answer both together as one request.",
    )
  }

  if (heard?.trim()) {
    const tail = heard.trim().slice(-HEARD_MAX)

    lines.push(`- The user interrupted your previous reply and heard it only up to: "${tail}"`)
  }

  return [...lines, CLOSING].join('\n')
}

/**
 * Ответ инструмента start (скилл walkthrough, ADR 0142): звонок с экраном поднят по просьбе,
 * которую человек написал, - пометки у этого хода нет, поэтому правила звонка едут здесь. Язык -
 * просьбы: голос всё равно выбирается по языку текста (ADR 0106).
 */
export const callStartedNote = (): string =>
  [
    'The voice call with the screen is on in this chat: from now on everything you write is spoken to the user, and they answer by voice.',
    "- Speak the language of the user's request, in short plain spoken sentences, no Markdown.",
    FOR_THE_EAR,
    '- In Russian, write ё wherever it belongs (всё, её, ещё, идёт).',
    '- Do not read out code, file paths, tables or links: put them in the chat and say that the details are in the chat.',
    '- Show what they asked right away by the walkthrough server rules: one short sentence of what you show, then highlight it. Nothing asked - ask with the ask tool what to show.',
    '- When the showing is done, call finish and wrap up in a sentence or two: the call goes on while the user talks, and the IDE hangs up after 5 seconds of their silence. Never hang up yourself.',
  ].join('\n')

const LANGUAGE =
  /^<system-reminder>\nVoice call: the user said this out loud \(language: ([a-z]{2})\)/

/** Пометка ли это - блок целиком, а не слова человека о ней. */
export const isVoiceNote = (text: string): boolean => text.startsWith(OPENING)

/** Пометка обратно в отметку голосовой реплики - для разговора из журнала. */
export const voiceFromNote = (text: string): VoiceMark | null => {
  const lang = LANGUAGE.exec(text)?.[1]

  return isVoiceLanguage(lang) ? { lang } : null
}

/**
 * Слова человека и пометка из одного текста - у провайдера, которому сообщение уходит одним
 * текстом: пометка стоит последней, через пустую строку.
 */
export const splitVoiceNote = (text: string): { text: string; voice: VoiceMark | null } => {
  const at = text.startsWith(OPENING) ? 0 : text.lastIndexOf(`\n\n${OPENING}`)

  if (at < 0) return { text, voice: null }

  const note = text.slice(at).trimStart()
  const end = note.indexOf(CLOSING)
  const rest = end < 0 ? '' : note.slice(end + CLOSING.length).trim()
  const before = text.slice(0, at).trimEnd()

  return { text: [before, rest].filter(Boolean).join('\n\n'), voice: voiceFromNote(note) }
}
