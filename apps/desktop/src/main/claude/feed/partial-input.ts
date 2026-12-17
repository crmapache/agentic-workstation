/** Где разбор: до объекта, ключ, двоеточие, значение, строка, чужое значение, после значения. */
type ReadState =
  'start' | 'key?' | 'key' | 'colon' | 'value?' | 'string' | 'other' | 'after' | 'end'

const ESCAPES: Record<string, string> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
}

const HEX4 = /^[\da-f]{4}$/i

const isSpace = (char: string) => char === ' ' || char === '\n' || char === '\r' || char === '\t'

/**
 * Вход вызова, пока модель его пишет. CLI шлёт вход кусками JSON (`input_json_delta`), а целым он
 * становится только в готовом сообщении - у агента и у записи большого файла это десятки секунд.
 * Строке вызова нужны строки верхнего уровня (поручение, тип, задание, путь, команда), поэтому
 * разбор берёт только их: законченные - целиком, последнюю - сколько написано. Числа, флаги,
 * объекты и массивы пропускаются, а не угадываются.
 *
 * Разбор потоковый: каждый кусок читается один раз, с того места, где кончился прошлый. Файл в
 * сорок тысяч знаков приходит тысячей кусков, и разбор всего пришедшего на каждом куске стоил бы
 * квадрат длины (ADR 0225).
 */
export class PartialInput {
  /** Строки верхнего уровня: законченные целиком, последняя - сколько написано. */
  readonly fields: Record<string, string> = {}
  /** Какие из строк уже дописаны (закрыты кавычкой). */
  readonly closed = new Set<string>()
  /** Сколько переводов строки в каждой строке - счёт строк файла, пока модель его пишет. */
  readonly breaks: Record<string, number> = {}

  private state: ReadState = 'start'
  private key = ''
  /** Начатый знак после обратной черты: `\`, `\u00` - допишется следующим куском. */
  private escape = ''
  /** Глубина и строка внутри пропускаемого значения: скобки в строке - не скобки. */
  private depth = 0
  private skipString = false
  private skipEscape = false

  push(chunk: string): void {
    for (const char of chunk) this.step(char)
  }

  private step(char: string) {
    switch (this.state) {
      case 'start':
        if (char === '{') this.state = 'key?'
        else if (!isSpace(char)) this.state = 'end'
        return
      case 'key?':
        if (char === '"') {
          this.key = ''
          this.state = 'key'
        } else if (char === '}') this.state = 'end'
        return
      case 'key':
        return this.readChar(char, (text) => (this.key += text), 'colon')
      case 'colon':
        if (char === ':') this.state = 'value?'
        return
      case 'value?':
        if (isSpace(char)) return
        if (char === '"') {
          this.fields[this.key] = ''
          this.breaks[this.key] = 0
          this.state = 'string'
        } else {
          this.depth = 0
          this.state = 'other'
          this.skip(char)
        }
        return
      case 'string':
        return this.readChar(char, (text) => this.append(text), 'after')
      case 'other':
        return this.skip(char)
      case 'after':
        if (char === ',') this.state = 'key?'
        else if (char === '}') this.state = 'end'
        return
      case 'end':
        return
    }
  }

  /** Знак строки (ключа или значения): закрывающая кавычка уводит в next. */
  private readChar(char: string, add: (text: string) => void, next: ReadState) {
    if (this.escape) {
      this.escape += char

      if (this.escape.length === 2 && this.escape !== '\\u') {
        add(ESCAPES[char] ?? char)
        this.escape = ''
      } else if (this.escape.length === 6) {
        const hex = this.escape.slice(2)

        add(HEX4.test(hex) ? String.fromCharCode(Number.parseInt(hex, 16)) : '')
        this.escape = ''
      }

      return
    }

    if (char === '\\') {
      this.escape = char
    } else if (char === '"') {
      if (next === 'after') this.closed.add(this.key)
      this.state = next
    } else {
      add(char)
    }
  }

  private append(text: string) {
    this.fields[this.key] += text

    if (text === '\n') this.breaks[this.key] = (this.breaks[this.key] ?? 0) + 1
  }

  /** Знак значения, которое не строка: до запятой или скобки его уровня. */
  private skip(char: string) {
    if (this.skipString) {
      if (this.skipEscape) this.skipEscape = false
      else if (char === '\\') this.skipEscape = true
      else if (char === '"') this.skipString = false
      return
    }

    if (char === '"') this.skipString = true
    else if (char === '{' || char === '[') this.depth++
    else if (char === '}' || char === ']') {
      if (this.depth === 0) this.state = 'end'
      else this.depth--
    } else if (char === ',' && this.depth === 0) this.state = 'key?'
  }
}
