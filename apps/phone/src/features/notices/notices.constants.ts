import {
  Bell,
  AlarmClock,
  FileCheck2,
  ListChecks,
  CircleAlert,
  ShieldQuestion,
  MessageCircleQuestion,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

/** Значок вида уведомления - те же, что у карточки окна IDE; незнакомый вид - колокольчик. */
export const KIND_ICONS: Readonly<Record<string, LucideIcon>> = {
  question: MessageCircleQuestion,
  permission: ShieldQuestion,
  plan: ListChecks,
  report: FileCheck2,
  failure: CircleAlert,
  message: Bell,
  reminder: AlarmClock,
}

/**
 * Кнопки, которые телефон нажимает в IDE (ADR 0245); прочие (ответ прогону задания, открыть файл
 * машины, показать прогон) IDE с телефона отказывает - они за столом.
 */
export const PRESSED_KINDS: ReadonlySet<string> = new Set(['reply', 'run', 'dismiss'])

/** Кнопки, которые уносят свои слова человека: ответ в разговор и запуск задания. */
export const WORDS_KINDS: ReadonlySet<string> = new Set(['reply', 'run'])

/** Слова закрытия, у которых есть свой текст; остальное - подпись нажатой кнопки как есть. */
export const OUTCOME_WORDS: ReadonlySet<string> = new Set([
  'dismissed',
  'withdrawn',
  'cancelled',
  'answered',
])

/** Сколько закрытых видно сразу: утром важно, что ждёт, а закрытое - справка. */
export const CLOSED_ROWS = 5

/** Свои слова к кнопке - не длиннее: поле одной реплики, а не документ. */
export const WORDS_MAX = 4000
