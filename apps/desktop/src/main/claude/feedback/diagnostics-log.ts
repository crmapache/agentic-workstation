import { createHash } from 'node:crypto'
import { homedir, userInfo } from 'node:os'

import {
  PATH_HASH_CHARS,
  DIAGNOSTICS_KEPT,
  DIAGNOSTICS_MAX_TEXT,
  DIAGNOSTICS_MIN_USER_NAME,
} from './feedback.constants'

/**
 * Кто говорит строку журнала - одно короткое слово, чтобы отчёт читался столбцом:
 * процесс CLI (старт, выход), его stderr, протокол (строка, которую не разобрали,
 * вопрос, которого панель не знает), сама обратная связь.
 */
export type DiagnosticSource = 'process' | 'stderr' | 'cli' | 'feedback'

export type DiagnosticEntry = { at: number; source: DiagnosticSource; text: string }

/** Что называет человека в чужом тексте: домашняя папка и имя пользователя машины. */
export type PrivateFacts = { home: string; user: string }

/**
 * Путь: два сегмента и больше, от корня, от диска, от `~/` или от `file://` (так Node
 * пишет кадры стека). Слева не буква, не двоеточие и не слеш: адрес сайта
 * (`https://host/a/b`) - место в сети, а не на диске, и хэш отнял бы у строки смысл.
 * Пунктуация обрывает путь, так что «index.js:12:5» сохраняет строку и столбец.
 */
const PATH_PATTERN =
  /(?<![\w:/~.])(?:file:\/\/|[A-Za-z]:[\\/]|~\/|\/)[^\s"'`,;:()[\]{}<>]*(?:[\\/][^\s"'`,;:()[\]{}<>]+)+/g

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Несколько символов хэша вместо того, что не должно уехать: путь превращается в метку
 * «тот же файл снова», не говоря, какой. Не обещание, что два пути не совпадут, - способ
 * сказать «этот же» внутри одного отчёта.
 */
export const shortHash = (text: string, length: number): string =>
  createHash('sha256').update(text, 'utf8').digest('base64url').slice(0, length)

/**
 * Убрать из строки пути и всё, что называет человека. Почти всё, что сюда приходит, -
 * чужой текст (предупреждение библиотеки из stderr CLI, сообщение файловой ошибки), а в
 * нём абсолютные пути с домашней папкой, то есть с именем. Путь становится коротким
 * хэшем самого себя: строка сохраняет смысл («не прочитал path:Ab3dEf»), а что за путь -
 * нет. Отличать «безобидные» системные пути от личных не пытаемся: правило, которое
 * ошибётся, выпустит домашнюю папку. Потом - домашняя папка и имя пользователя вне путей
 * («permission denied for user maksim» слешей не содержит).
 */
export const scrubPrivate = (text: string, facts: PrivateFacts): string => {
  let line = text.replace(PATH_PATTERN, (path) => `path:${shortHash(path, PATH_HASH_CHARS)}`)

  if (facts.home.length > 1) line = line.split(facts.home).join('~')

  if (facts.user.length >= DIAGNOSTICS_MIN_USER_NAME) {
    line = line.replace(new RegExp(`\\b${escapeRegExp(facts.user)}\\b`, 'g'), '<user>')
  }

  return line
}

/**
 * Последние несколько сотен технических событий панели - чтобы человеку, сообщающему о
 * баге, было что приложить. Только на время работы IDE, на диск не пишется: это буфер для
 * отчёта, который пишут сейчас, а не история того, как IDE использовали.
 *
 * Содержимого сюда нельзя: вызывающий передаёт, что случилось и какого размера, а не саму
 * вещь (текст промпта, ответ, содержимое файла). Буфер уезжает наружу в отчёте.
 */
export class DiagnosticsLog {
  private entries: DiagnosticEntry[] = []

  constructor(private readonly scrub: (text: string) => string) {}

  /** Строка в журнал: пробелы сжаты, пути и имя убраны, длина обрезана. */
  note(source: DiagnosticSource, text: string, at = Date.now()): void {
    const line = this.scrub(text.trim().replace(/\s+/g, ' ')).slice(0, DIAGNOSTICS_MAX_TEXT)

    if (!line) return

    this.entries.push({ at, source, text: line })

    if (this.entries.length > DIAGNOSTICS_KEPT) this.entries.shift()
  }

  /** Всё, что держится сейчас, от старого к новому. */
  tail(): DiagnosticEntry[] {
    return [...this.entries]
  }
}

const privateFacts = (): PrivateFacts => {
  try {
    return { home: homedir(), user: userInfo().username }
  } catch {
    return { home: homedir(), user: '' }
  }
}

const facts = privateFacts()

/** Вычистить строку фактами этой машины - для журнала и для чужого текста в отчёте. */
export const scrubText = (text: string): string => scrubPrivate(text, facts)

/** Один журнал на всё приложение: баг не принадлежит проекту, важен порядок событий везде. */
export const diagnostics = new DiagnosticsLog(scrubText)

/**
 * Короткий вход для мест по всей панели. Сбой журнала не стоит сбоя разговора: худшее,
 * что даст потерянная строка, - отчёт потоньше.
 */
export const noteDiagnostic = (source: DiagnosticSource, text: string): void => {
  try {
    diagnostics.note(source, text)
  } catch (error) {
    console.warn('[feedback] строка журнала диагностики не записалась:', error)
  }
}
