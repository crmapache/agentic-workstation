/**
 * Вопрос AskUserQuestion, как его шлёт IDE и разговору, и уведомлению (PendingWire, InboxQuestionWire):
 * текст, короткая метка, варианты и можно ли несколько.
 */
export type AskedQuestion = {
  question: string
  header: string
  options: { label: string; description: string }[]
  multiSelect: boolean
}
