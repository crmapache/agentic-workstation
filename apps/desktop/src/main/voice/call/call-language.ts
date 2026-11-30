import type { VoiceLanguage } from '@shared/voice'
import { isVoiceLanguage } from '@shared/voice'

import { readLanguage } from '../speech/text-language'
import { wordsOf, isAddressed } from './voice-words'

/**
 * Язык звонка (ADR 0138): его задаёт первая реплика, дальше он не скачет за каждой фразой.
 * Сменить его может только явная просьба человека («давай по-английски», «speak Spanish»,
 * «habla en inglés»). Реплика на другом языке - чужая речь рядом (приложение озвучивает ходы,
 * человек говорит не с ИИ) или ошибка распознавания: агенту она не уходит.
 */

/** Короче стольких слов язык реплики не судится: «да», «ok», «sí» бывают в любом разговоре. */
const JUDGED_MIN_WORDS = 3

/** Языки, которые узнаются по письму: реплика без их букв - точно не на них. */
const BY_SCRIPT: ReadonlySet<VoiceLanguage> = new Set(['ru', 'hi', 'ja'])

/** Как язык называют по-русски (основа), по-английски и по-испански. */
const NAMES: Record<VoiceLanguage, { ru: string; en: string; es: string }> = {
  en: { ru: 'англ', en: 'english', es: 'ingl[eé]s' },
  es: { ru: 'испан', en: 'spanish', es: 'espa[nñ]ol|castellano' },
  ru: { ru: 'русск', en: 'russian', es: 'ruso' },
  pt: { ru: 'португал', en: 'portuguese', es: 'portugu[eé]s' },
  fr: { ru: 'француз', en: 'french', es: 'franc[eé]s' },
  de: { ru: 'немец', en: 'german', es: 'alem[aá]n' },
  it: { ru: 'итальян', en: 'italian', es: 'italiano' },
  ja: { ru: 'японск', en: 'japanese', es: 'japon[eé]s' },
  hi: { ru: 'хинди', en: 'hindi', es: 'hindi' },
  nl: { ru: 'голланд|нидерланд', en: 'dutch', es: 'neerland[eé]s|holand[eé]s' },
}

/**
 * Просьба - глагол разговора и сразу язык: между ними только «мне», «теперь», «пожалуйста» и
 * подобное. «Напиши письмо на английском» и «ответь ему по-английски» - просьбы о деле, а не о
 * языке звонка.
 */
const RU_CUE =
  '(?:говори|поговорим|разговаривай|давай|общайся|пообщаемся|отвечай|ответь|перейди|перейд[её]м|переходи|переключись|переключимся|продолжай|продолжим)'
const RU_FILL = '(?:\\s+(?:мне|со\\s+мной|теперь|дальше|пожалуйста|уже|лучше|только|давай))*'
const EN_CUE =
  "(?:speak|talk|reply|answer|respond|continue|switch|change|let's\\s+(?:speak|talk|switch|continue))"
const EN_FILL =
  '(?:\\s+(?:to\\s+me|with\\s+me|now|please|from\\s+now\\s+on|the\\s+language|back|only))*'
const ES_CUE =
  '(?:habla|h[aá]blame|hablemos|responde|resp[oó]ndeme|contesta|cont[eé]stame|sigue|sigamos|contin[uú]a|cambia|cambiemos|pasa|pasemos)'
const ES_FILL = '(?:\\s+(?:me|conmigo|ahora|por\\s+favor|el\\s+idioma|mejor|solo))*'

const requestOf = (language: VoiceLanguage): RegExp => {
  const { ru, en, es } = NAMES[language]

  return new RegExp(
    [
      `${RU_CUE}${RU_FILL}\\s+(?:по-(?:${ru})\\S*|на\\s+(?:${ru})\\S*)`,
      `${EN_CUE}${EN_FILL}(?:\\s+(?:in|to|into))?\\s+(?:${en})\\b`,
      `${ES_CUE}${ES_FILL}(?:\\s+(?:en|al|a))?\\s+(?:${es})(?![\\p{L}])`,
    ].join('|'),
    'iu',
  )
}

const REQUESTS = (Object.keys(NAMES) as VoiceLanguage[]).map(
  (language) => [language, requestOf(language)] as const,
)

/** Язык, на который человек явно просит перейти; просьбы нет - null. */
export const askedLanguage = (text: string): VoiceLanguage | null => {
  const plain = text.toLowerCase().replace(/ё/g, 'е')

  return REQUESTS.find(([, request]) => request.test(plain))?.[0] ?? null
}

/**
 * Реплика не на языке звонка. Короткую не судим. Письмо решает сразу (кириллица для русского),
 * уверенные служебные слова - тоже; латиницу, которую слова не решили, судит ярлык Flux.
 */
export const isForeign = (
  text: string,
  labels: readonly string[],
  call: VoiceLanguage,
  minWords = JUDGED_MIN_WORDS,
): boolean => {
  if (wordsOf(text).length < minWords) return false

  const read = readLanguage(text)

  if (read.sure) return read.language !== call
  if (read.language && BY_SCRIPT.has(call) && !read.leaders.includes(call)) return true
  if (read.leaders.length === 1 && read.leaders[0] === call) return false

  const label = labels.find(isVoiceLanguage)

  return label !== undefined && label !== call
}

/**
 * Чужая речь поверх ответа агента: она не должна его обрывать. Решать надо с первых слов, пока
 * голос агента ещё звучит, поэтому язык с письмом (русский) судится с одного слова: латиница без
 * кириллицы - не человек на языке звонка. Латинские языки - как реплика, с трёх слов. Языков
 * человека в звонке бывает несколько (ADR 0151): чужая - речь не на одном из них. Обращение
 * («стой», «слушай») - не чужая речь ни на каком языке.
 */
export const isForeignSpeech = (
  text: string,
  labels: readonly string[],
  languages: readonly VoiceLanguage[],
): boolean =>
  languages.length > 0 &&
  !isAddressed(text) &&
  languages.every((call) =>
    isForeign(text, labels, call, BY_SCRIPT.has(call) ? 1 : JUDGED_MIN_WORDS),
  )
