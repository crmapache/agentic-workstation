/**
 * Что нового в переписке с тех пор, как модель её прочла (ADR 0240): строки текста вокруг поля
 * сообщения сейчас и тогда. Новая строка - чьё-то новое сообщение, и отправка подготовленного
 * ответа может стать неуместной. Время («5 min», «hace 2 minutos»), «печатает…», статусы доставки и
 * счётчики меняются сами - их сравнение не считает (ADR 0255). Чистые функции - держит тест.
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
    'by recipient recipients received',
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

/**
 * Месяцы - только в полной отметке времени с годом («28 Oct 2026 at 5:52 AM» - так Telegram
 * подписывает сообщения). Без года это бывает ответом: «5 de mayo».
 */
const MONTHS = new Set(
  [
    'january february march april may june july august september october november december',
    'jan feb mar apr jun jul aug sep sept oct nov dec',
    'enero febrero marzo abril mayo junio julio agosto septiembre setiembre octubre noviembre',
    'diciembre ene abr ago set dic',
    'января февраля марта апреля мая июня июля августа сентября октября ноября декабря',
    'янв фев мар апр июн июл авг сен сент окт ноя дек г',
    'janeiro fevereiro março maio junho julho setembro outubro novembro dezembro fev mai out dez',
  ]
    .join(' ')
    .split(' '),
)

const YEAR = /\b20\d\d\b/

/** Кто-то печатает или записывает голос: строка о состоянии, даже с именем человека. */
const TYPING =
  /\b(?:typing|recording audio|escribiendo|grabando audio|digitando|gravando áudio)\b|печата|записывает/iu

/** Слова строки без чисел, знаков и эмодзи. */
const wordsOf = (line: string): string[] =>
  line
    .toLowerCase()
    .replace(/[\p{N}\p{P}\p{S}]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

/** Строка, которая меняется сама: время, «печатает…», статус доставки, «черновик сохранён». */
export const isStateLine = (line: string): boolean => {
  if (TYPING.test(line)) return true

  const isDated = YEAR.test(line)

  return wordsOf(line).every((word) => STATE_WORDS.has(word) || (isDated && MONTHS.has(word)))
}

/** Строка без того, что меняется само: чисел и слов времени и состояния. */
const coreOf = (line: string): string =>
  wordsOf(line)
    .filter((word) => !STATE_WORDS.has(word))
    .join(' ')

/** Место строки: ближайшие строки над ней и под ней, которые есть и в другой переписке. */
const placeOf = (lines: readonly string[], index: number, other: ReadonlySet<string>) => {
  let above = index - 1
  let below = index + 1

  while (above >= 0 && !other.has(lines[above] ?? '')) above -= 1
  while (below < lines.length && !other.has(lines[below] ?? '')) below += 1

  return { above: lines[above], below: lines[below] }
}

/**
 * Та же строка с другим числом или статусом: «осталось 8000 знаков» стало «осталось 7445», «3
 * members» - «3 members, 1 online». Прежней больше нет, а новая стоит ровно на её месте. Место
 * важно: «Ok» уехал за верх ленты, а внизу пришло «Ok!» - это новое сообщение.
 */
const changedLine = (before: readonly string[], after: readonly string[]) => {
  const was = new Set(before)
  const now = new Set(after)
  const gone = new Map<string, number[]>()

  for (const [index, line] of before.entries()) {
    const core = now.has(line) ? '' : coreOf(line)

    if (core) gone.set(core, [...(gone.get(core) ?? []), index])
  }

  return (line: string, index: number): boolean => {
    const at = placeOf(after, index, was)

    return (gone.get(coreOf(line)) ?? []).some((old) => {
      const then = placeOf(before, old, now)

      return at.above === then.above && at.below === then.below
    })
  }
}

/** Сколько раз встречается каждая строка. */
const countLines = (lines: readonly string[]): Map<string, number> => {
  const counts = new Map<string, number>()

  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1)

  return counts
}

/** Строки lines, которых нет в counts: каждая найденная вычитается, так что вторая такая же - лишняя. */
const beyond = (lines: readonly string[], counts: Map<string, number>): [string, number][] =>
  [...lines.entries()].flatMap(([index, line]) => {
    const left = counts.get(line) ?? 0

    if (left > 0) counts.set(line, left - 1)

    return left > 0 ? [] : [[line, index]]
  })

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
  const hasChanged = changedLine(before, after)

  return beyond(after, countLines(before))
    .filter(([line, index]) => !isStateLine(line) && !expected(line) && !hasChanged(line, index))
    .map(([line]) => line)
}

/**
 * Прочитанное вместе: строки сейчас и те прежние, что уехали с экрана, - вернутся, новостью не
 * станут. Не сумма: удвоенный счёт спрятал бы второе «Ok», которое придёт потом.
 */
export const mergeLines = (before: readonly string[], now: readonly string[]): string[] => [
  ...beyond(before, countLines(now)).map(([line]) => line),
  ...now,
]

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
