import type { TFunction } from 'i18next'

import type { FeedbackLeft, FeedbackPickNote } from '@shared/claude-feedback'
import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_FILE_BYTES,
  FEEDBACK_MAX_TEXT_CHARS,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

import type { ScreenNoticeValue } from '../claude.types'
import type { FeedbackResult, FeedbackProblem } from '../feedback.types'
import { humanBytes, pickNoteEntries } from '../feedback.utils'

/** Потолки словами - одни на все фразы экрана. */
const limits = () => ({
  max: FEEDBACK_MAX_FILES,
  size: humanBytes(FEEDBACK_MAX_FILE_BYTES),
  budget: humanBytes(FEEDBACK_MAX_TOTAL_BYTES),
})

/** Почему Send недоступна - словами. */
export const problemText = (problem: FeedbackProblem, t: TFunction): string =>
  t(`claudeCode.feedback.problems.${problem}`, {
    ...limits(),
    max: problem === 'tooLong' ? FEEDBACK_MAX_TEXT_CHARS : FEEDBACK_MAX_FILES,
  })

/** Что из выбранного не встало в список - одной фразой: «Left out: one file bigger than 10 MB». */
export const pickNoteText = (note: FeedbackPickNote, t: TFunction): string => {
  const parts = pickNoteEntries(note).map(([reason, count]) =>
    t(`claudeCode.feedback.picked.${reason}`, { count, ...limits() }),
  )

  return `${t('claudeCode.feedback.picked.lead')} ${parts.join(', ')}.`
}

const leftText = (left: FeedbackLeft, t: TFunction): string =>
  t(`claudeCode.feedback.left.${left.reason}`, { name: left.name, ...limits() })

/**
 * Исход последней попытки - плашкой над экраном: зелёной, когда ушло всё, красной во всех
 * остальных случаях - «ушло не всё» тоже повод посмотреть, а не поздравить.
 */
export const resultNotice = (result: FeedbackResult | null, t: TFunction): ScreenNoticeValue => {
  if (!result) return null

  if (result.kind === 'sent') return { tone: 'success', text: t('claudeCode.feedback.sent') }

  if (result.kind === 'partly') {
    const files = result.left.map((left) => leftText(left, t)).join(', ')

    return { tone: 'danger', text: t('claudeCode.feedback.sentPartly', { files }) }
  }

  // Отказ и сбой сервиса называют его код; кода нет (ответа не было) - общая фраза.
  const needsStatus = result.failure === 'refused' || result.failure === 'service'

  if (needsStatus && result.status === null) {
    return { tone: 'danger', text: t('claudeCode.feedback.notSent') }
  }

  return {
    tone: 'danger',
    text: t(`claudeCode.feedback.failed.${result.failure}`, { status: result.status }),
  }
}
