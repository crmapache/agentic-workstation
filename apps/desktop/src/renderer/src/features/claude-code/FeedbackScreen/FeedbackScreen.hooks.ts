import type { Conversation } from '@shared/claude'
import type { FeedbackAttachment } from '@shared/claude-feedback'

import { usePanelPrefs } from '../claude.queries'
import { useFeedbackActions } from '../feedback.queries'
import { useFeedbackStore } from '../feedback.store'
import { logsFit, resultOf, feedbackProblem } from '../feedback.utils'

/**
 * Черновик отзыва и его отправка. Почта в поле - то, что человек ввёл в этот заход, а
 * пока он поля не трогал - запомненная. Исход кладётся в стор, а не в экран: ушёл на
 * предпросмотр посреди отправки - вернувшись, увидишь, чем кончилось.
 */
export const useFeedbackDraft = (
  conversation: Conversation | null,
  attachments: readonly FeedbackAttachment[],
) => {
  const draft = useFeedbackStore((store) => store.draft)
  const editDraft = useFeedbackStore((store) => store.editDraft)
  const clearSent = useFeedbackStore((store) => store.clearSent)
  const { feedbackEmail } = usePanelPrefs()
  const { send } = useFeedbackActions()
  const email = draft.email ?? feedbackEmail
  const logsOn = draft.logs && logsFit(draft.kind)
  const problem = feedbackProblem(draft.text, attachments)

  const handleSend = async () => {
    if (problem || draft.sending) return

    editDraft({ sending: true, result: null })

    try {
      const outcome = await send.mutateAsync({
        kind: draft.kind,
        text: draft.text.trim(),
        email: email.trim(),
        logs: logsOn,
        conversationId: conversation?.id ?? null,
      })

      if (outcome.sent) clearSent(resultOf(outcome))
      else editDraft({ sending: false, result: resultOf(outcome) })
    } catch {
      editDraft({ sending: false, result: { kind: 'failed', failure: 'service', status: null } })
    }
  }

  return { draft, editDraft, email, logsOn, problem, send: handleSend }
}
