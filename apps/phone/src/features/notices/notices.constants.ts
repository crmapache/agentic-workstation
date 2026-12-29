import {
  Bell,
  ThumbsUp,
  AlarmClock,
  FileCheck2,
  ListChecks,
  ThumbsDown,
  CircleAlert,
  ShieldQuestion,
  MessageCircleQuestion,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { InboxRatingWire } from '@agentic-workstation/remote-protocol/inbox-wire-types'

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

/** Оценки уведомления (ADR 0308) в том же порядке и теми же значками, что в окне. */
export const RATINGS: readonly { rating: InboxRatingWire; icon: LucideIcon }[] = [
  { rating: 'up', icon: ThumbsUp },
  { rating: 'down', icon: ThumbsDown },
]

/**
 * Кнопки, которые телефон умеет нажать в IDE (ADR 0245, 0257, 0259); примет ли нажатие она - в
 * `atPhone` самой кнопки. Открыть файл машины - за столом.
 */
export const PRESSED_KINDS: ReadonlySet<string> = new Set([
  'reply',
  'run',
  'dismiss',
  'allow',
  'deny',
  'approve',
  'revise',
  'answer',
  'runAgain',
  'resume',
  'syncCalendar',
])

/** Что принимает с телефона IDE постарше, которая `atPhone` ещё не шлёт. */
export const PRESSED_BEFORE: ReadonlySet<string> = new Set(['reply', 'run', 'dismiss'])

/** Кнопки, которые уносят свои слова человека: ответ в разговор, запуск задания, правка плана. */
export const WORDS_KINDS: ReadonlySet<string> = new Set(['reply', 'run', 'revise'])

/** Слова закрытия, у которых есть свой текст; остальное - подпись нажатой кнопки как есть. */
export const OUTCOME_WORDS: ReadonlySet<string> = new Set([
  'dismissed',
  'withdrawn',
  'cancelled',
  'answered',
  'tidied',
])

/** Сколько закрытых видно сразу: утром важно, что ждёт, а закрытое - справка. */
export const CLOSED_ROWS = 5

/** Свои слова к кнопке - не длиннее: поле одной реплики, а не документ. */
export const WORDS_MAX = 4000
