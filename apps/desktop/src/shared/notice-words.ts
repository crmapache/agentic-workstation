import type { InboxRating, InboxActionKind } from './inbox'
import type { TaskFailure } from './tasks'

/**
 * Слова уведомления для модели там, где само оно несёт только код: подписи кнопок IDE, причины
 * сбоя и свои уведомления без текста. Чип собирает окно, ответ get_notification - главный процесс,
 * у которого i18n нет, а модели нужно одно и то же. С тем, что видит человек (`inbox.actions`,
 * `tasks.failures`, `inbox.reasons`), слова сверяет `notice-words.test.ts` окна.
 */

/** Подпись кнопки, которую IDE поставила сама: у кнопки от ИИ подпись своя. */
export const BUTTON_WORDS: Readonly<Record<InboxActionKind, string>> = {
  reply: 'Reply',
  open: 'Open',
  dismiss: 'Dismiss',
  allow: 'Allow',
  deny: 'Deny',
  approve: 'Approve plan',
  revise: 'Keep planning',
  answer: 'Send answer',
  showRun: 'Show run',
  openChat: 'Open in chat',
  runAgain: 'Run again',
  resume: 'Continue',
  showCalendar: 'Show calendar',
  syncCalendar: 'Sync now',
  openVault: 'Open in Vault',
  run: 'Run now',
}

/** Почему прогон не дошёл до конца или не начался. */
export const FAILURE_WORDS: Readonly<Record<TaskFailure | 'checkFailed', string>> = {
  noClaude: 'Claude Code is not installed or not found.',
  noCli: 'The AI provider of this task is not installed or not found.',
  folderMissing: 'The project folder is gone.',
  startFailed: 'The AI did not start.',
  crashed: 'The AI stopped unexpectedly.',
  turnError: 'The run ended with an error.',
  tooLong: 'The run worked for more than 3 hours and was stopped.',
  ideClosed: 'The run was interrupted when the IDE closed.',
  overBudget: 'The goal reached its budget. Raise it in the task and continue.',
  wakeLimit: 'The goal woke up too many times today and was stopped.',
  expired: 'The goal ran out of its days without a result.',
  gaveUp: 'The goal could not be reached.',
  chatOnly: 'Antigravity works only in its own chat: Google does not allow it to run unattended.',
  checkFailed: 'The check before the run failed.',
}

/** Своё уведомление IDE без текста (ADR 0241, 0244); {{cap}} - потолок трат, он лежит в detail. */
export const REASON_WORDS: Readonly<Record<'checkRecovered' | 'budgetReached', string>> = {
  checkRecovered: 'The check works again.',
  budgetReached: 'Reached its daily spending cap of ${{cap}}. Scheduled runs wait until tomorrow.',
}

/** Оценка человека (ADR 0308) - этими же словами её просит инструмент list_ratings. */
export const RATING_WORDS: Readonly<Record<InboxRating, string>> = {
  up: 'useful',
  down: 'not useful',
}

/** Слово по коду с диска: незнакомый код - undefined, а не чужое поле объекта. */
export const wordOf = (words: Readonly<Record<string, string>>, code: string) =>
  Object.hasOwn(words, code) ? words[code] : undefined
