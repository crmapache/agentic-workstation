/**
 * Что нового в переписке с тех пор, как модель её прочла (ADR 0240): строки текста вокруг поля
 * сообщения сейчас и тогда. Новая строка - чьё-то новое сообщение, и отправка подготовленного
 * ответа может стать неуместной. Время («5 min», «hace 2 minutos»), «печатает…» и статусы
 * доставки меняются сами - их сравнение не считает. Чистые функции - держит тест.
 */

/** Строк переписки больше - хвост не сравнивается: мегабайты ленты сверке не нужны. */
const CONVERSATION_LINES_MAX = 6000

/** Текст переписки - строками: пробелы сжаты, пустые строки убраны. */
export const conversationLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, CONVERSATION_LINES_MAX)

/**
 * Слова, из которых состоят строки времени и состояния: «2 min ago», «hace 5 minutos», «был в
 * сети вчера», «Delivered», «Draft saved». Строка только из них, чисел и знаков - не сообщение.
 */
const STATE_WORDS = new Set(
  [
    // en
    'a ago am an and are at d day days delivered draft edited h hour hours hr hrs is just last',
    'm min mins minute minutes mo month months now offline online p pm read s saved saving sec',
    'secs second seconds seen sending sent today w week weeks wk y year years yesterday yr active',
    // es
    'activa activo ahora al año años ayer borrador conectada conectado de del día días el en',
    'enviado enviando entregado escribiendo guardado guardando hace hoy hora horas la las leido',
    'leído linea línea mes meses min minuto minutos seg segundo segundos semana semanas ult',
    'ultima última últ ultimo último vez visto',
    // ru
    'в был была были вчера дн день дней дня доставлено изменено мин минут минуту минуты назад',
    'недавно нед онлайн отправлено прочитано сегодня сейчас сек секунд секунду секунды сети',
    'сохранено сохраняется только ч час часа часов черновик что а',
    // pt
    'agora digitando enviada entregue há hoje mensagem ontem rascunho visto',
    // размер файла у карточки вложения: «84 KB», «1,2 МБ»
    'b k kb mb gb bytes б кб мб гб байт',
  ]
    .join(' ')
    .split(' '),
)

/** Кто-то печатает или записывает голос: строка о состоянии, даже с именем человека. */
const TYPING =
  /\b(?:typing|recording audio|escribiendo|grabando audio|digitando|gravando áudio)\b|печата|записывает/iu

/** Строка, которая меняется сама: время, «печатает…», статус доставки, «черновик сохранён». */
export const isStateLine = (line: string): boolean => {
  if (TYPING.test(line)) return true

  const words = line
    .toLowerCase()
    .replace(/[\p{N}\p{P}\p{S}]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

  return words.every((word) => STATE_WORDS.has(word))
}

/**
 * Строки, которых не было в переписке тогда (before) и которые не меняются сами. Сравнение - по
 * счёту: вторая такая же строка («Ok») - тоже новая. expected - чего ждать и не считать новостью:
 * строки самого сообщения (черновик в списке чатов) и имена приложенных файлов.
 */
export const newLines = (
  before: readonly string[],
  after: readonly string[],
  expected: (line: string) => boolean = () => false,
): string[] => {
  const seen = new Map<string, number>()

  for (const line of before) seen.set(line, (seen.get(line) ?? 0) + 1)

  const news: string[] = []

  for (const line of after) {
    const left = seen.get(line) ?? 0

    if (left > 0) {
      seen.set(line, left - 1)
      continue
    }

    if (!isStateLine(line) && !expected(line)) news.push(line)
  }

  return news
}

/** Сколько новых строк и знаков показать модели в отказе: суть видна, ответ не раздут. */
const NEWS_LINES_SHOWN = 20
const NEWS_CHARS_SHOWN = 1200

/** Новые строки для отказа: по строке, длинное обрезано, сколько не показано - сказано. */
export const newsText = (news: readonly string[]): string => {
  const shown: string[] = []
  let size = 0

  for (const line of news.slice(0, NEWS_LINES_SHOWN)) {
    if (size + line.length > NEWS_CHARS_SHOWN) break

    shown.push(`> ${line}`)
    size += line.length
  }

  const hidden = news.length - shown.length

  return hidden > 0 ? [...shown, `(${hidden} more new lines)`].join('\n') : shown.join('\n')
}
