import type { FeedItem } from '@shared/claude-feed'

import type { DiagnosticEntry } from './diagnostics-log'
import { outlineOf } from './feedback-outline'
import { REPORT_MAX_CHARS, REPORT_FEED_ITEMS } from './feedback.constants'

const CONVERSATION_HEAD = '--- this conversation, in outline ---'
const TROUBLE_HEAD = '--- what the panel ran into ---'
const CUT_NOTE = '(the earlier part of the outline was cut to keep this short)\n\n'

/**
 * Из чего собран отчёт. items null - вкладки нет, о разговоре сказать нечего; scrub
 * вычищает пути и имя из того немногого чужого текста, что попадает в отчёт.
 */
export type ReportParts = {
  environment: readonly string[]
  items: readonly FeedItem[] | null
  events: readonly DiagnosticEntry[]
  scrub: (text: string) => string
}

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Строка журнала: когда (часы - чтобы сопоставить с чем-то ещё, что случилось), кто и
 * что сказал. Числа без локали: арабские или деванагари цифры сделали бы столбец нечитаемым.
 */
const eventLine = ({ at, source, text }: DiagnosticEntry): string => {
  const clock = new Date(at)
  const time = `${pad(clock.getHours())}:${pad(clock.getMinutes())}:${pad(clock.getSeconds())}`

  return `${time} ${source.padEnd(8)} ${text}`
}

/**
 * Потолок отчёта - срезом с начала разговора: окружение читают первым, а что сломалось -
 * случилось последним. Заголовок разговора остаётся на месте и говорит, что срезано,
 * иначе отчёт читался бы битым файлом, а не укороченным.
 */
const trimToBudget = (report: string): string => {
  if (report.length <= REPORT_MAX_CHARS) return report

  const at = report.indexOf(CONVERSATION_HEAD)

  if (at < 0) return report.slice(0, REPORT_MAX_CHARS)

  const head = `${report.slice(0, at + CONVERSATION_HEAD.length)}\n\n`
  const rest = report.slice(at + CONVERSATION_HEAD.length).replace(/^\n+/, '')
  const room = REPORT_MAX_CHARS - head.length - CUT_NOTE.length

  return room > 0 ? head + CUT_NOTE + rest.slice(-room) : report.slice(0, REPORT_MAX_CHARS)
}

/**
 * Отладочный отчёт к отзыву - и обещание при нём: только технические факты (версии,
 * очертания разговора, что сломалось), ни текста разговора, ни имён файлов, ни путей.
 * Обещание держится устройством, а не аккуратностью (feedback-outline.ts). Человек видит
 * эту же строку целиком до отправки - второй, полной версии для сети нет.
 */
export const buildFeedbackReport = ({ environment, items, events, scrub }: ReportParts): string => {
  const outline = items ? outlineOf(items.slice(-REPORT_FEED_ITEMS), scrub) : []
  const lines = [
    ...environment,
    '',
    CONVERSATION_HEAD,
    '',
    ...(outline.length > 0 ? outline : ['nothing yet in this conversation']),
    '',
    TROUBLE_HEAD,
    '',
    ...(events.length > 0 ? events.map(eventLine) : ['nothing went wrong']),
  ]

  return trimToBudget(`${lines.join('\n')}\n`)
}
