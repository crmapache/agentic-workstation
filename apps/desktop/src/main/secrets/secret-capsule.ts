import type { ComputerRuntime } from '../computer/computer-runtime'
import type { InboxService } from '../inbox/inbox-service'
import type { SecretsRuntime } from './secrets-setup'

/**
 * Вопрос хранилища к разговору, который держит компьютер, - и в капсуле Computer Use, с ответом той
 * же кнопкой карточки (ADR 0173): капсула фокус не берёт, и клавиатура остаётся у приложения, куда
 * ИИ печатает секрет. Карточка в окне IDE остаётся: ответить можно и там.
 */
export const wireSecretCapsule = (
  secrets: SecretsRuntime,
  computer: ComputerRuntime,
  inbox: InboxService,
): void => {
  secrets.questions = {
    asked: (question) => computer.secretAsked(question),
    settled: (itemId) => computer.secretSettled(itemId),
  }
  computer.answerSecret = (itemId, actionId) => {
    void inbox
      .act({ itemId, actionId, text: '', answers: null })
      .catch((error: unknown) => console.warn('[secrets] ответ из капсулы не дошёл:', error))
  }
}
