import type { VoiceBargeIn } from '@shared/voice'

import type { FluxTurn } from '../deepgram/flux-turn'
import { confidenceOf } from '../deepgram/flux-turn'
import type { SaidNow } from './mouth-echo'
import { isEcho, wordsOf, hasStopWord, isBackchannel, hasAttentionWord } from './voice-words'

/**
 * Окно проверки после StartOfTurn (spec, «Перебивание», шаг 2): за это время слова должны
 * подтвердить, что человек правда говорит, иначе громкость возвращается.
 */
export const BARGE_IN_WINDOW_MS = 700
/** Громкость ответа, пока проверяем: агента слышно, но он не мешает говорить. */
export const DUCK_LEVEL = 0.2

/** Столько слов и меньше - короткая реплика: эхо сверяется со звучащим прямо сейчас (ADR 0187). */
const SHORT_WORDS = 2

/** Уверенность одного слова, которого хватает, чтобы агент замолчал (ADR 0187). */
const ONE_WORD_CONFIDENCE = 0.7

/**
 * stop - человек точно обращается к ИИ (слово остановки или обращения): оборвать ответ; hold -
 * похоже, человек заговорил: замолчать и держать ответ до его реплики (ADR 0187); wait - ещё
 * неясно; ignore - этот уровень голосом не перебить.
 */
export type BargeVerdict = 'stop' | 'hold' | 'wait' | 'ignore'

/**
 * Перебил ли человек агента (spec, таблица «Чувствительность»): слово остановки - всегда да;
 * «только кнопкой» - голосом нет; слово обращения («слушай», ADR 0151) - да; поддакивание и эхо
 * своего ответа - ещё нет; дальше - по числу слов и уверенности уровня. Замолчать по hold не
 * страшно ошибиться (ADR 0187): реплика окажется эхом или «угу» - агент договорит с оборванного
 * предложения, поэтому среднему уровню хватает одного уверенного слова. Короткая реплика сверяется
 * с эхом звучащего сейчас, длинная - со всем, через что тянется ход Flux (said, MouthEcho).
 */
export const judgeBargeIn = (level: VoiceBargeIn, turn: FluxTurn, said: SaidNow): BargeVerdict => {
  const text = turn.transcript

  if (hasStopWord(text)) return 'stop'
  if (level === 'button') return 'ignore'
  if (hasAttentionWord(text)) return 'stop'

  const count = Math.max(wordsOf(text).length, turn.words.length)
  const echo = count <= SHORT_WORDS ? said.near : said.all

  if (isBackchannel(text) || isEcho(text, echo)) return 'wait'

  const confidence = confidenceOf(turn.words)

  switch (level) {
    case 'high':
      return count >= 1 ? 'hold' : 'wait'
    case 'medium':
      return count >= 2 || (count === 1 && confidence >= ONE_WORD_CONFIDENCE) ? 'hold' : 'wait'
    case 'low':
      return count >= 3 && confidence >= ONE_WORD_CONFIDENCE ? 'hold' : 'wait'
  }
}
